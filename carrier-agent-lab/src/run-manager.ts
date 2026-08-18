import { randomUUID } from "node:crypto";
import { rm } from "node:fs/promises";
import { join } from "node:path";
import type { LabConfig } from "./config.js";
import type { TrackingRequest, TrackingResult } from "./contracts.js";
import {
  sanitizeRunAttachment,
  sanitizeTraceDataWithRedactions,
  sanitizeTraceText,
  redactSensitiveText,
  type RunEventAttachment,
  type RunEventInput,
  type RunEventOutcome,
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
  turn?: number;
  decisionSummary?: string;
  toolName?: string;
  toolCallId?: string;
  toolInput?: SafeTraceValue;
  toolOutput?: SafeTraceValue;
  durationMs?: number;
  outcome?: RunEventOutcome;
  attachments?: RunEventAttachment[];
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
        current.error = redactSensitiveText(error, [current.request.reference], 1000);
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
    if (record.events.length > 100) {
      const removed = record.events.splice(0, record.events.length - 100);
      for (const attachment of removed.flatMap((event) => event.attachments ?? [])) {
        void rm(join(this.config.rootDir, "artifacts", record.id, attachment.artifactId), { force: true })
          .catch(() => undefined);
      }
    }
  }

  private appendEvent(record: RunRecord, update: RunEventUpdate): void {
    const input: RunEventInput = typeof update === "string" ? { message: update } : update;
    const sensitiveValues = [record.request.reference];
    const event: RunEvent = {
      at: record.updatedAt,
      message: redactSensitiveText(input.message, sensitiveValues, 1200),
      type: input.type ?? "SYSTEM",
      sequence: (record.events.at(-1)?.sequence ?? 0) + 1,
    };
    const turn = input.turn;
    if (typeof turn === "number" && Number.isInteger(turn) && turn > 0) event.turn = turn;
    if (input.decisionSummary) {
      event.decisionSummary = redactSensitiveText(input.decisionSummary, sensitiveValues, 360);
    }
    if (input.toolName) event.toolName = sanitizeTraceText(input.toolName, 100);
    if (input.toolCallId) event.toolCallId = sanitizeTraceText(input.toolCallId, 160);
    if (input.toolInput !== undefined) {
      event.toolInput = sanitizeTraceDataWithRedactions(input.toolInput, sensitiveValues);
    }
    if (input.toolOutput !== undefined) {
      event.toolOutput = sanitizeTraceDataWithRedactions(input.toolOutput, sensitiveValues);
    }
    if (typeof input.durationMs === "number" && Number.isFinite(input.durationMs) && input.durationMs >= 0) {
      event.durationMs = Math.min(Math.round(input.durationMs), 24 * 60 * 60 * 1000);
    }
    const outcome = input.outcome;
    if (outcome === "RUNNING" || outcome === "SUCCESS" || outcome === "ERROR") event.outcome = outcome;
    if (input.attachments) {
      const attachments = input.attachments
        .slice(0, 8)
        .map((attachment) => sanitizeRunAttachment(attachment))
        .filter((attachment): attachment is RunEventAttachment => attachment !== null);
      if (attachments.length > 0) event.attachments = attachments;
    }
    if (input.status) event.status = sanitizeTraceText(input.status, 80);
    if (input.data !== undefined) event.data = sanitizeTraceDataWithRedactions(input.data, sensitiveValues);
    record.events.push(event);
  }

  private trim(): void {
    if (this.runs.size <= 100) return;
    const removable = [...this.runs.values()]
      .filter((record) => !["QUEUED", "RUNNING"].includes(record.state))
      .sort((left, right) => left.updatedAt.localeCompare(right.updatedAt));
    for (const record of removable.slice(0, this.runs.size - 100)) {
      this.runs.delete(record.id);
      void rm(join(this.config.rootDir, "artifacts", record.id), { recursive: true, force: true })
        .catch(() => undefined);
    }
  }
}
