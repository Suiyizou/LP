import assert from "node:assert/strict";
import {
  calculatePacking,
  cancelPackingCalculation,
  estimatePackingWorkload,
  estimateRemainingPackingTime,
  packingTimeoutPolicyFromEstimate,
  stopPackingWithCurrentResult
} from "../src/services/packingClient.js";

// Fake time keeps the five-minute behaviour deterministic and instantaneous.
const originals = {
  Worker: globalThis.Worker,
  setTimeout: globalThis.setTimeout,
  clearTimeout: globalThis.clearTimeout,
  now: Date.now
};
let now = 1_000;
let timerSequence = 0;
const timers = new Map();
const workers = [];
class FakeWorker {
  constructor() {
    workers.push(this);
    this.terminated = false;
  }
  postMessage(message) {
    if (FakeWorker.failPost) throw new Error("POST_FAILED");
    this.request = message;
  }
  terminate() { this.terminated = true; }
  emit(type, data = {}) {
    this.onmessage?.({ data: { id: this.request.id, type, ...data } });
  }
}
globalThis.Worker = FakeWorker;
globalThis.setTimeout = (callback, delay) => {
  const id = ++timerSequence;
  timers.set(id, { callback, at: now + delay });
  return id;
};
globalThis.clearTimeout = (id) => timers.delete(id);
Date.now = () => now;
function advance(milliseconds) {
  const target = now + milliseconds;
  let next;
  while ((next = [...timers.entries()].sort((a, b) => a[1].at - b[1].at).find(([, timer]) => timer.at <= target))) {
    const [id, timer] = next;
    timers.delete(id);
    now = timer.at;
    timer.callback();
  }
  now = target;
}
function observed(promise) {
  const state = { settled: false };
  state.done = promise.then(
    (result) => { state.settled = true; state.result = result; },
    (error) => { state.settled = true; state.error = error; }
  );
  return state;
}
const payload = { cargos: [{ id: "a", quantity: 200 }], containers: [{ id: "40hq" }] };
let assertions = 0;
function check(condition, label) {
  assert.ok(condition, label);
  assertions++;
}

try {
  const notices = [];
  const activities = [];
  const job = observed(calculatePacking(payload, {
    onLongRunning: (info) => notices.push(info),
    onActivity: (info) => activities.push(info)
  }));
  const worker = workers.at(-1);
  check(worker.request.payload.progressOptions.enabled, "long-running notices request real worker progress");
  advance(181_000);
  await Promise.resolve();
  check(!job.settled && !worker.terminated, "3-minute inactivity does not reject or terminate");
  advance(118_999);
  check(notices.length === 0, "five-minute reminder does not fire early");
  advance(1);
  await Promise.resolve();
  check(notices.length === 1 && notices[0].elapsedMs === 300_000, "five-minute reminder fires once at five minutes");
  check(notices[0].idle && notices[0].lastActivityAgeMs === 300_000, "inactivity is advisory data only");
  check(notices[0].estimatedRemainingMs === null, "unknown search does not invent an ETA");
  check(!job.settled && !worker.terminated, "five-minute reminder leaves job running");
  advance(20 * 60_000);
  await Promise.resolve();
  check(notices.length === 1 && !job.settled, "longer runs remain alive without repeated notices");
  worker.emit("progress", { progress: { phase: "search", completedContainers: 0, totalContainers: 1 } });
  check(activities.at(-1).lastProgress.phase === "search", "activity exposes the newly received progress");
  const oldHandler = worker.onmessage;
  worker.emit("result", { result: { evaluations: [], partial: false } });
  await job.done;
  check(!job.error && job.result.partial === false, "a slow calculation can still complete successfully");
  check(worker.terminated && timers.size === 0 && worker.onmessage === null && worker.onerror === null, "completion releases all handlers, workers and timers");
  const activityCount = activities.length;
  oldHandler({ data: { id: worker.request.id, type: "progress", progress: { percent: 99 } } });
  check(activities.length === activityCount, "queued messages after settle are ignored");

  const stopJob = observed(calculatePacking(payload));
  const stopWorker = workers.at(-1);
  check(stopPackingWithCurrentResult() === false && !stopWorker.terminated, "stop with no result must not terminate the search");
  stopWorker.emit("progress", { progress: { percent: 75 } });
  check(stopPackingWithCurrentResult() === false, "progress alone is not a usable result");
  const partial = { partial: true, evaluations: [{ container: { id: "40hq" }, fitStatus: "fit" }], bestContainerId: "40hq" };
  stopWorker.emit("partial", { result: partial });
  check(stopPackingWithCurrentResult() === true, "available partial result can be explicitly accepted");
  await stopJob.done;
  check(stopJob.result.searchStopped === true && stopJob.result.partial === true, "user-stopped result remains labelled partial");
  check(stopJob.result.evaluations[0].searchStopped === true, "individual evaluations expose user-stop status for reports");
  check(partial.searchStopped === undefined && partial.evaluations[0].searchStopped === undefined, "stopping does not mutate the received partial");
  check(timers.size === 0 && stopPackingWithCurrentResult() === false, "stop cleans up the active job");

  const cancelJob = observed(calculatePacking(payload));
  cancelPackingCalculation();
  await cancelJob.done;
  check(cancelJob.error?.code === "PACKING_CANCELLED", "explicit cancellation remains a distinct failure");
  check(workers.at(-1).terminated && timers.size === 0, "cancel clears worker and timer");

  const staleActivities = [];
  const replaced = observed(calculatePacking(payload, { onActivity: (info) => staleActivities.push(info) }));
  const replacedWorker = workers.at(-1);
  const replacedHandler = replacedWorker.onmessage;
  const replacement = observed(calculatePacking(payload));
  const replacementWorker = workers.at(-1);
  await replaced.done;
  check(replaced.error?.code === "PACKING_CANCELLED", "a new job cancels the previous one");
  replacedHandler({ data: { id: replacedWorker.request.id, type: "partial", result: partial } });
  replacementWorker.onmessage({ data: { id: replacedWorker.request.id, type: "partial", result: partial } });
  check(staleActivities.length === 0 && stopPackingWithCurrentResult() === false, "old job events cannot pollute the replacement partial result");
  replacementWorker.emit("result", { result: { evaluations: [] } });
  await replacement.done;

  for (const failureKind of ["error-message", "runtime-error", "deserialization-error", "post-error"]) {
    FakeWorker.failPost = failureKind === "post-error";
    const failure = observed(calculatePacking(payload));
    const failedWorker = workers.at(-1);
    if (failureKind === "error-message") failedWorker.emit("error", { message: "INVALID_INPUT" });
    if (failureKind === "runtime-error") failedWorker.onerror({ message: "WORKER_CRASHED" });
    if (failureKind === "deserialization-error") failedWorker.onmessageerror({});
    await failure.done;
    check(failure.error instanceof Error, `${failureKind} still rejects rather than hanging`);
    check(failedWorker.terminated && timers.size === 0, `${failureKind} releases resources`);
    FakeWorker.failPost = false;
  }

  const comparableProgress = { estimateComparableContainers: true, completedContainers: 1, totalContainers: 3 };
  assert.deepEqual(estimateRemainingPackingTime(comparableProgress, 100_000), { minSeconds: 120, maxSeconds: 360 });
  assertions++;
  for (const [progress, elapsed, idleAge] of [
    [null, 100_000, 0],
    [{ percent: 80 }, 100_000, 0],
    [{ ...comparableProgress, estimateComparableContainers: false }, 100_000, 0],
    [{ ...comparableProgress, fixedContainerGoal: true }, 100_000, 0],
    [{ ...comparableProgress, completedContainers: 0 }, 100_000, 0],
    [{ ...comparableProgress, completedContainers: 3 }, 100_000, 0],
    [comparableProgress, 100_000, 61_000],
    [comparableProgress, Infinity, 0]
  ]) check(estimateRemainingPackingTime(progress, elapsed, idleAge) === null, "unreliable remaining time is explicitly unknown");

  const fixedWorkload = estimatePackingWorkload({
    ...payload,
    containers: [{ id: "20gp" }, { id: "40hq" }],
    loadingGoal: { mode: "fixed-capacity", containerId: "40hq", containerCount: 1 },
    searchMode: "fast"
  });
  check(fixedWorkload.containerCount === 1 && fixedWorkload.fixedContainerGoal, "fixed-capacity estimate selects exactly the requested container");
  check(fixedWorkload.searchMode === "fast" && fixedWorkload.estimateIsGuarantee === false, "fast-mode workload is explicitly advisory");
  const policy = packingTimeoutPolicyFromEstimate({ level: "heavy", seconds: 3600 });
  check(policy.hardTimeoutMs === null && policy.idleTimeoutMs === null && policy.autoTerminate === false, "legacy timeout policy explicitly disables deadlines");
  check(policy.longRunningNoticeMs === 300_000, "notice threshold does not depend on estimated workload");
  console.log(`Packing client lifecycle: ${assertions} checks passed (fake 25-minute run, partial stop, cancel, errors, stale events, cautious ETA).`);
} finally {
  cancelPackingCalculation();
  globalThis.Worker = originals.Worker;
  globalThis.setTimeout = originals.setTimeout;
  globalThis.clearTimeout = originals.clearTimeout;
  Date.now = originals.now;
}
