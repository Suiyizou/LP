import { randomUUID } from "node:crypto";
import type { LabConfig } from "./config.js";
import type { TrackingRequest, TrackingResult } from "./contracts.js";
import {
  sanitizeTraceData,
  sanitizeTraceText,
  type RunEventInput,
  type RunEventType,
  type RunEventUpdate,
  type SafeTraceValue,
} from "./run-events.js";
import { executeTracking, type ExecuteOptions } from "./workflow.js";

export type RunState = "QUEUED" | "RUNNING" | "COMPLETED" | "FAILED" | "CANCELLED";

export interface RunEvent {
  at: string;
  message: string;
  type: RunEventType;
  sequence: number;
  toolName?: string;
  toolCallId?: string;
  status?: string;
  data?: SafeTraceValue;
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
      events: [{ at: now, message: "任务已进入船司 Agent 队列", type: "SYSTEM", sequence: 1 }],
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
      this.appendEvent(record, { type: "SYSTEM", message: "任务已取消", status: "CANCELLED" });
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
      this.appendEvent(current, { type: "SYSTEM", message: "Agent 开始执行", status: "RUNNING" });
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
        this.appendEvent(timedOutRecord, {
          type: "ERROR",
          message: "任务超过最长执行时间，正在安全关闭浏览器",
          status: "TIMEOUT",
        });
      });
    }, this.config.execution.runTimeoutMs);
    try {
      const result = await this.executor({
        runId: id,
        request: record.request,
        config: this.config,
        signal: controller.signal,
        onEvent: (event) => this.update(id, (current) => {
          if (current.state === "RUNNING") this.appendEvent(current, event);
        }),
      });
      if (controller.signal.aborted || timedOut) return;
      this.update(id, (current) => {
        current.state = "COMPLETED";
        current.result = result;
        this.appendEvent(current, {
          type: "RESULT",
          message: `任务完成：${result.status}`,
          status: result.status,
          data: { containerCount: result.containers.length, evidenceCount: result.evidence.length },
        });
      });
    } catch (error) {
      const current = this.runs.get(id);
      if (current?.state === "CANCELLED" || timedOut) return;
      this.update(id, (current) => {
        current.state = "FAILED";
        current.error = sanitizeTraceText(error, 1000);
        this.appendEvent(current, {
          type: "ERROR",
          message: `任务失败：${current.error}`,
          status: "FAILED",
        });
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

  private appendEvent(record: RunRecord, update: RunEventUpdate): void {
    const input: RunEventInput = typeof update === "string" ? { message: update } : update;
    const event: RunEvent = {
      at: record.updatedAt,
      message: sanitizeTraceText(input.message, 1200),
      type: input.type ?? "SYSTEM",
      sequence: (record.events.at(-1)?.sequence ?? 0) + 1,
    };
    if (input.toolName) event.toolName = sanitizeTraceText(input.toolName, 100);
    if (input.toolCallId) event.toolCallId = sanitizeTraceText(input.toolCallId, 160);
    if (input.status) event.status = sanitizeTraceText(input.status, 80);
    if (input.data !== undefined) event.data = sanitizeTraceData(input.data);
    record.events.push(event);
  }

  private trim(): void {
    if (this.runs.size <= 100) return;
    const removable = [...this.runs.values()]
      .filter((record) => !["QUEUED", "RUNNING"].includes(record.state))
      .sort((left, right) => left.updatedAt.localeCompare(right.updatedAt));
    for (const record of removable.slice(0, this.runs.size - 100)) this.runs.delete(record.id);
  }
}
