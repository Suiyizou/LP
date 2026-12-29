import { packingResumeFingerprint } from "../utils/packingResumeFingerprint.js";

let currentJob = null;
let currentJobId = 0;

export function cancelPackingCalculation() {
  currentJob?.cancel();
}

export function stopPackingWithCurrentResult() {
  return currentJob?.stopWithCurrentResult() || false;
}

const PACKING_IDLE_NOTICE_MS = 3 * 60 * 1000;
const PACKING_LONG_RUNNING_NOTICE_MS = 5 * 60 * 1000;
const EXPECTED_BUDGET_MS = {
  light: 30 * 1000,
  medium: 90 * 1000,
  heavy: 3 * 60 * 1000
};
const MINIMUM_BOX_RESCUE_BUDGET_SECONDS = 8;
const MINIMUM_BOX_RESCUE_MAX_UNITS = 240;
const MINIMUM_BOX_RESCUE_MAX_TYPES = 12;

export function calculatePacking(payload, options = {}) {
  currentJob?.cancel();

  const jobId = ++currentJobId;
  const worker = new Worker(new URL("../workers/packingWorker.js", import.meta.url), { type: "module" });
  const workload = estimatePackingWorkload(payload);
  const timeoutPolicy = packingTimeoutPolicyFromEstimate(workload);
  const startedAt = Date.now();
  const onDecision = typeof options.onDecision === "function" ? options.onDecision : null;
  const onPartialResult = typeof options.onPartialResult === "function" ? options.onPartialResult : null;
  const onProgress = typeof options.onProgress === "function" ? options.onProgress : null;
  const onLongRunning = typeof options.onLongRunning === "function" ? options.onLongRunning : null;
  const onActivity = typeof options.onActivity === "function" ? options.onActivity : null;

  return new Promise((resolve, reject) => {
    let noticeTimer = 0;
    let settled = false;
    let lastActivityAt = startedAt;
    let lastProgress = null;
    let lastPartialResult = null;

    const cleanup = () => {
      globalThis.clearTimeout(noticeTimer);
      worker.onmessage = null;
      worker.onerror = null;
      worker.onmessageerror = null;
      worker.terminate();
      if (currentJob?.id === jobId) currentJob = null;
    };

    const settle = (callback) => {
      if (settled) return;
      settled = true;
      cleanup();
      callback();
    };

    const activityInfo = () => {
      const elapsedMs = Math.max(0, Date.now() - startedAt);
      const lastActivityAgeMs = Math.max(0, Date.now() - lastActivityAt);
      const estimate = workload.fixedContainerGoal
        ? null
        : estimateRemainingPackingTime(lastProgress, elapsedMs, lastActivityAgeMs);
      return {
        elapsedMs,
        lastActivityAt,
        lastActivityAgeMs,
        idle: lastActivityAgeMs >= PACKING_IDLE_NOTICE_MS,
        lastProgress,
        partialResult: lastPartialResult,
        workload,
        estimatedRemainingMs: estimate ? { min: estimate.minSeconds * 1000, max: estimate.maxSeconds * 1000 } : null,
        estimatedRemainingSeconds: estimate
      };
    };

    const markActivity = (kind) => {
      lastActivityAt = Date.now();
      onActivity?.({ ...activityInfo(), kind });
    };

    currentJob = {
      id: jobId,
      stopWithCurrentResult() {
        if (settled || !lastPartialResult) return false;
        settle(() => resolve({
          ...lastPartialResult,
          searchStopped: true,
          evaluations: Array.isArray(lastPartialResult.evaluations)
            ? lastPartialResult.evaluations.map((evaluation) => ({
              ...evaluation,
              searchStopped: true,
              searchMode: evaluation.searchMode || workload.searchMode
            }))
            : lastPartialResult.evaluations
        }));
        return true;
      },
      cancel() {
        settle(() => {
          const error = new Error("PACKING_CANCELLED");
          error.code = "PACKING_CANCELLED";
          reject(error);
        });
      }
    };

    // Elapsed time is an advisory, never a reason to discard an ongoing search.
    noticeTimer = globalThis.setTimeout(() => {
      if (settled || currentJob?.id !== jobId) return;
      onLongRunning?.(activityInfo());
    }, timeoutPolicy.longRunningNoticeMs);

    worker.onmessage = (event) => {
      const { id, type, result, message, decisions, progress } = event.data || {};
      if (settled || id !== jobId || currentJob?.id !== jobId) return;
      if (type === "progress") lastProgress = progress || null;
      if (type === "partial") lastPartialResult = result || null;
      markActivity(type);
      if (type === "decision") {
        onDecision?.(Array.isArray(decisions) ? decisions : []);
        return;
      }
      if (type === "progress") {
        onProgress?.(progress || null);
        return;
      }
      if (type === "partial") {
        onPartialResult?.(result);
        return;
      }
      if (type === "result") settle(() => resolve(result));
      else settle(() => reject(new Error(message || "本机计算失败")));
    };

    worker.onerror = (error) => {
      if (settled || currentJob?.id !== jobId) return;
      settle(() => reject(new Error(error.message || "本机计算失败")));
    };
    worker.onmessageerror = () => {
      if (settled || currentJob?.id !== jobId) return;
      settle(() => reject(new Error("PACKING_MESSAGE_ERROR")));
    };

    try {
      worker.postMessage({
        id: jobId,
        payload: {
          ...toWorkerPayload(payload),
          traceOptions: {
            enabled: Boolean(onDecision),
            maxEntries: Number(options.maxDecisionEntries || 240),
            batchSize: Number(options.decisionBatchSize || 12)
          },
          progressOptions: {
            enabled: Boolean(onProgress || onLongRunning || onActivity),
            intervalMs: Number(options.progressIntervalMs || 250)
          }
        }
      });
    } catch (error) {
      settle(() => reject(error));
    }
  });
}

function toWorkerPayload(payload) {
  return JSON.parse(JSON.stringify(payload));
}

export function packingTimeoutPolicyFromEstimate(estimate = {}) {
  const level = ["light", "medium", "heavy"].includes(estimate.level) ? estimate.level : "light";
  return {
    level,
    expectedMs: EXPECTED_BUDGET_MS[level],
    // Retain the old field names for callers, but explicitly disable deadlines.
    idleTimeoutMs: null,
    hardTimeoutMs: null,
    autoTerminate: false,
    longRunningNoticeMs: PACKING_LONG_RUNNING_NOTICE_MS
  };
}

export function estimateRemainingPackingTime(progress, elapsedMs, lastActivityAgeMs = 0) {
  // A progress percent is a phase indicator, not a linear measure of search work.
  // Only an explicit comparable-work signal makes extrapolation defensible.
  if (!progress || progress.estimateComparableContainers !== true || progress.fixedContainerGoal === true) return null;
  const completed = Number(progress.completedContainers);
  const total = Number(progress.totalContainers);
  const elapsed = Number(elapsedMs);
  const idleAge = Number(lastActivityAgeMs);
  if (!Number.isInteger(completed) || !Number.isInteger(total) || completed < 1 || total <= completed) return null;
  if (!Number.isFinite(elapsed) || elapsed <= 0 || !Number.isFinite(idleAge) || idleAge < 0 || idleAge > 60000) return null;
  const projectedSeconds = elapsed / completed * (total - completed) / 1000;
  return {
    minSeconds: Math.max(1, Math.floor(projectedSeconds * 0.6)),
    maxSeconds: Math.max(2, Math.ceil(projectedSeconds * 1.8))
  };
}

export function estimatePackingWorkload(payload = {}) {
  const cargos = payload.cargos || [];
  const fixedContainerGoal = payload.loadingGoal?.mode === "fixed-capacity";
  const searchMode = payload.searchMode === "fast" ? "fast" : "standard";
  const selectedContainerId = String(payload.loadingGoal?.containerId || "");
  const eligibleContainers = fixedContainerGoal
    ? (payload.containers || []).filter((container) => String(container?.id || "") === selectedContainerId).slice(0, 1)
    : (payload.containers || []);
  const containersById = new Map(eligibleContainers.map((container) => [String(container?.id || ""), container]));
  const completedContainerIds = new Set(
    (payload.resumeEvaluations || [])
      .filter((evaluation) => {
        const containerId = String(evaluation?.container?.id || "");
        const container = containersById.get(containerId);
        return containerId
          && containerId !== "mixed-plan"
          && container
          && evaluation?.resumeFingerprint === packingResumeFingerprint(container, payload);
      })
      .map((evaluation) => String(evaluation.container.id))
      .filter((id) => id && id !== "mixed-plan")
  );
  const containers = eligibleContainers.filter((container) => !completedContainerIds.has(String(container?.id || "")));
  const rawUnitCount = cargos.reduce((sum, cargo) => sum + Math.max(0, Math.floor(Number(cargo.quantity || 0))), 0);
  const typeCount = cargos.length;
  const activeTypeCount = cargos.filter((cargo) => Math.max(0, Math.floor(Number(cargo.quantity || 0))) > 0).length;
  const groupingEnabled = rawUnitCount >= 80;
  const groupSize = rawUnitCount >= 240 ? 8 : rawUnitCount >= 160 ? 6 : 4;
  const solverUnitCount = cargos.reduce((sum, cargo) => {
    const quantity = Math.max(0, Math.floor(Number(cargo.quantity || 0)));
    if (groupingEnabled && quantity >= 12) return sum + Math.ceil(quantity / groupSize);
    return sum + quantity;
  }, 0);
  const typeFactor = Math.max(1, Math.log2(typeCount + 1));
  const diversityPenalty = typeCount >= 80 ? 2.2 : typeCount >= 40 ? 1.55 : 1;
  const containerCount = Math.max(1, containers.length);
  const specialContainerCount = containers.filter(isSpecialContainerForEstimate).length;
  const strategyFactor = searchMode === "fast" ? 0.55 : 1 + (LOCAL_SEARCH_PASS_ESTIMATE / 10);
  const specialPenalty = 1 + specialContainerCount * 0.38;
  const mixedPlanPenalty = containerCount >= 2 ? 1.22 : 1;
  const score = solverUnitCount * containerCount * typeFactor * diversityPenalty * strategyFactor * specialPenalty * mixedPlanPenalty;
  const baseSeconds = Math.max(2, Math.ceil(score / 120));
  const minimumBoxRescueCandidateCount = !fixedContainerGoal && searchMode !== "fast" && rawUnitCount > 0
    && rawUnitCount <= MINIMUM_BOX_RESCUE_MAX_UNITS
    && activeTypeCount <= MINIMUM_BOX_RESCUE_MAX_TYPES
    ? containers.filter((container) => !isFlatRackContainerForEstimate(container)).length
    : 0;
  const minimumBoxRescueBudgetSeconds = minimumBoxRescueCandidateCount * MINIMUM_BOX_RESCUE_BUDGET_SECONDS;
  const seconds = baseSeconds + minimumBoxRescueBudgetSeconds;
  const hasGrouping = solverUnitCount < rawUnitCount;
  const level = seconds >= 90 || typeCount >= 80 ? "heavy" : seconds >= 25 || typeCount >= 40 ? "medium" : "light";
  const title = hasGrouping ? "已启用同规格块化" : "预计计算耗时";
  const detail = hasGrouping
    ? `原始 ${rawUnitCount} 件压缩为约 ${solverUnitCount} 个搜索块，预计 ${formatDuration(seconds)}。`
    : `${typeCount} 类 / ${rawUnitCount} 件 / ${containerCount} 个箱型，预计 ${formatDuration(seconds)}。`;
  const advice = typeCount >= 40
    ? "货物种类较多，算法会保留更多候选组合；可以等待，或按项目/批次拆分后再算。"
    : "数量较大时系统会优先合并同规格货物，减少浏览器计算压力。";

  return {
    level,
    title,
    detail,
    advice,
    seconds,
    durationLabel: formatDuration(seconds),
    rawUnitCount,
    solverUnitCount,
    typeCount,
    activeTypeCount,
    containerCount,
    specialContainerCount,
    minimumBoxRescueCandidateCount,
    minimumBoxRescueBudgetSeconds,
    completedContainerCount: completedContainerIds.size,
    hasGrouping,
    fixedContainerGoal,
    searchMode,
    estimateIsGuarantee: false
  };
}

const LOCAL_SEARCH_PASS_ESTIMATE = 2;

function isFlatRackContainerForEstimate(container) {
  if (container?.ignoreHeightLimit === true) return true;
  const equipmentClass = String(container?.equipmentClass || "").trim().toUpperCase();
  if (["GP", "HQ", "45HQ", "RF", "FR", "MIX"].includes(equipmentClass)) return equipmentClass === "FR";
  const id = String(container?.id || "").toLowerCase();
  const name = String(container?.name || "").toLowerCase();
  return /fr|flat/.test(`${id} ${name}`) || /\u5e73\u677f/.test(name);
}

function isSpecialContainerForEstimate(container) {
  const profile = `${container?.usagePriority || ""} ${container?.visualKind || ""} ${container?.equipmentClass || ""} ${container?.id || ""} ${container?.name || ""}`.toLowerCase();
  return /special|flat|rack|reefer|\u51b7\u85cf|\u5e73\u677f|fr|rf/.test(profile);
}

function formatDuration(seconds) {
  if (seconds < 60) return `${seconds} 秒`;
  const minutes = Math.floor(seconds / 60);
  const rest = seconds % 60;
  return rest ? `${minutes} 分 ${rest} 秒` : `${minutes} 分钟`;
}
