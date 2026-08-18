import { randomUUID } from "node:crypto";
import type { LabConfig } from "./config.js";
import type { TrackingRequest, TrackingResult } from "./contracts.js";
import { executeTracking, type ExecuteOptions } from "./workflow.js";

export type RunState = "QUEUED" | "RUNNING" | "COMPLETED" | "FAILED" | "CANCELLED";

export interface RunEvent {
  at: string;
  message: string;
}

export interface RunRecord {
  id: string;
  state: RunState;
  request: TrackingRequest;
  createdAt: string;
  updatedAt: string;
  events: RunEvent[];
  result: TrackingResult | null;
  error: string | null;
}

export type TrackingExecutor = (options: ExecuteOptions) => Promise<TrackingResult>;

export class RunQueueFullError extends Error {
  constructor(readonly queueLimit: number) {
    super(`Carrier Agent queue is full (maximum ${queueLimit} waiting tasks)`);
    this.name = "RunQueueFullError";
  }
}

export class RunManager {
  private readonly runs = new Map<string, RunRecord>();
  private readonly abortControllers = new Map<string, AbortController>();
  private readonly pendingIds: string[] = [];
  private activeCount = 0;

  constructor(
    private readonly config: LabConfig,
    private readonly executor: TrackingExecutor = executeTracking,
  ) {}

  create(request: TrackingRequest): RunRecord {
    if (this.activeCount >= this.config.execution.maxConcurrency
      && this.pendingIds.length >= this.config.execution.queueLimit) {
      throw new RunQueueFullError(this.config.execution.queueLimit);
    }
    const now = new Date().toISOString();
    const record: RunRecord = {
      id: randomUUID(),
      state: "QUEUED",
      request,
      createdAt: now,
      updatedAt: now,
      events: [{ at: now, message: "任务已进入船司 Agent 队列" }],
      result: null,
      error: null,
    };
    this.runs.set(record.id, record);
    this.pendingIds.push(record.id);
    this.trim();
    this.drain();
    return structuredClone(record);
  }

  get(id: string): RunRecord | null {
    const record = this.runs.get(id);
    return record ? structuredClone(record) : null;
  }

  cancel(id: string): RunRecord | null {
    const record = this.runs.get(id);
    if (!record) return null;
    if (["QUEUED", "RUNNING"].includes(record.state)) {
      this.abortControllers.get(id)?.abort();
      const pendingIndex = this.pendingIds.indexOf(id);
      if (pendingIndex >= 0) this.pendingIds.splice(pendingIndex, 1);
      record.state = "CANCELLED";
      record.updatedAt = new Date().toISOString();
      record.events.push({ at: record.updatedAt, message: "任务已取消" });
    }
    return structuredClone(record);
  }

  stats(): {
    active: number;
    queued: number;
    maxConcurrency: number;
    queueLimit: number;
  } {
    return {
      active: this.activeCount,
      queued: this.pendingIds.length,
      maxConcurrency: this.config.execution.maxConcurrency,
      queueLimit: this.config.execution.queueLimit,
    };
  }

  private drain(): void {
    while (this.activeCount < this.config.execution.maxConcurrency && this.pendingIds.length > 0) {
      const id = this.pendingIds.shift()!;
      const record = this.runs.get(id);
      if (!record || record.state !== "QUEUED") continue;
      this.activeCount += 1;
      void this.start(id).finally(() => {
        this.activeCount -= 1;
        this.drain();
      });
    }
  }

  private async start(id: string): Promise<void> {
    const record = this.runs.get(id);
    if (!record || record.state !== "QUEUED") return;
    const controller = new AbortController();
    this.abortControllers.set(id, controller);
    this.update(id, (current) => {
      current.state = "RUNNING";
      current.events.push({ at: current.updatedAt, message: "Agent 开始执行" });
    });
    let timedOut = false;
    const timeoutHandle = setTimeout(() => {
      const current = this.runs.get(id);
      if (!current || current.state !== "RUNNING") return;
      timedOut = true;
      controller.abort();
      this.update(id, (timedOutRecord) => {
        timedOutRecord.state = "FAILED";
        timedOutRecord.error = `Agent run exceeded ${this.config.execution.runTimeoutMs}ms deadline`;
        timedOutRecord.events.push({ at: timedOutRecord.updatedAt, message: "任务超过最长执行时间，正在安全关闭浏览器" });
      });
    }, this.config.execution.runTimeoutMs);
    try {
      const result = await this.executor({
        runId: id,
        request: record.request,
        config: this.config,
        signal: controller.signal,
        onEvent: (message) => this.update(id, (current) => {
          if (current.state === "RUNNING") current.events.push({ at: current.updatedAt, message });
        }),
      });
      if (controller.signal.aborted || timedOut) return;
      this.update(id, (current) => {
        current.state = "COMPLETED";
        current.result = result;
        current.events.push({ at: current.updatedAt, message: `任务完成：${result.status}` });
      });
    } catch (error) {
      const current = this.runs.get(id);
      if (current?.state === "CANCELLED" || timedOut) return;
      this.update(id, (current) => {
        current.state = "FAILED";
        current.error = error instanceof Error ? error.message : String(error);
        current.events.push({ at: current.updatedAt, message: `任务失败：${current.error}` });
      });
    } finally {
      clearTimeout(timeoutHandle);
      this.abortControllers.delete(id);
    }
  }

  private update(id: string, callback: (record: RunRecord) => void): void {
    const record = this.runs.get(id);
    if (!record) return;
    record.updatedAt = new Date().toISOString();
    callback(record);
    if (record.events.length > 100) record.events.splice(0, record.events.length - 100);
  }

  private trim(): void {
    if (this.runs.size <= 100) return;
    const removable = [...this.runs.values()]
      .filter((record) => !["QUEUED", "RUNNING"].includes(record.state))
      .sort((left, right) => left.updatedAt.localeCompare(right.updatedAt));
    for (const record of removable.slice(0, this.runs.size - 100)) this.runs.delete(record.id);
  }
}
