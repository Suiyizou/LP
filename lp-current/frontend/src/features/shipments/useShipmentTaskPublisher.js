import { computed, onScopeDispose, ref, watch } from "vue";
import {
  createTaskEditor,
  chooseImportTarget,
  restoreTaskEditor,
  reviewTaskRows,
  taskDraftPayload,
  taskTargetId,
  taskMayPublish,
  taskRuns
} from "./shipmentTaskDraft.js";
import { canDeleteShipmentTask, taskWasRemoved } from "./shipmentTaskBatch.js";

export function useShipmentTaskPublisher({
  api,
  reportError,
  confirmDiscard = () => false,
  confirmPublish = () => true,
  confirmTaskAction = () => true,
  confirmDelete = () => true,
  onCompleted = () => {},
  scheduler = globalThis
}) {
  const tasks = ref([]);
  const selected = ref(null);
  const editor = ref(createTaskEditor());
  const baseline = ref(JSON.stringify(editor.value));
  const reviewed = ref(false);
  const busy = ref("");
  const loading = ref(false);
  const error = ref(null);
  const pollError = ref(null);
  const notice = ref("");
  const dirty = computed(() => JSON.stringify(editor.value) !== baseline.value);
  const hasDraft = computed(() => selected.value?.status === "DRAFT" || editor.value.rows.length > 0);
  const review = computed(() => reviewTaskRows(editor.value));
  const itemCount = computed(() => review.value.filter(({ item }) => item).length);
  const issueCount = computed(() =>
    review.value.reduce((count, { errors }) => count + errors.length, 0)
  );
  const canPublish = computed(
    () =>
      !busy.value &&
      taskMayPublish(selected.value, {
        dirty: dirty.value,
        reviewed: reviewed.value,
        issues: issueCount.value,
        items: itemCount.value
      })
  );
  let disposed = false;
  let pollTimer;
  let sequence = 0;
  let listRequest = 0;
  const completed = new Set();
  const removed = new Set();

  watch(
    editor,
    () => {
      reviewed.value = false;
    },
    { deep: true, flush: "sync" }
  );

  function acknowledgeCompletion(task) {
    if (!task || task.mode !== "IMPORT" || taskRuns.has(task.status) || completed.has(task.taskId))
      return;
    if (task.items?.some((item) => item.shipmentId)) {
      completed.add(task.taskId);
      onCompleted(task);
    }
  }

  function remember(task) {
    const index = tasks.value.findIndex(({ taskId }) => taskId === task.taskId);
    if (index < 0) tasks.value.unshift(task);
    else tasks.value[index] = task;
    acknowledgeCompletion(task);
  }

  function apply(task) {
    remember(task);
    selected.value = task;
    editor.value = task.status === "DRAFT" ? restoreTaskEditor(task) : createTaskEditor();
    baseline.value = JSON.stringify(editor.value);
    reviewed.value = false;
  }

  function reset() {
    selected.value = null;
    editor.value = createTaskEditor();
    baseline.value = JSON.stringify(editor.value);
    reviewed.value = false;
  }

  function discardAllowed() {
    return !dirty.value || confirmDiscard();
  }

  function startNew({ discardConfirmed = false } = {}) {
    if (busy.value || (!discardConfirmed && !discardAllowed())) return false;
    sequence++;
    error.value = null;
    pollError.value = null;
    notice.value = "";
    reset();
    return true;
  }

  async function list() {
    const request = ++listRequest;
    const before = sequence;
    loading.value = true;
    try {
      const result = await api.list();
      if (disposed || request !== listRequest || !Array.isArray(result)) return;
      if (before === sequence) {
        tasks.value = result.filter(({ taskId }) => !removed.has(taskId));
      } else {
        const seen = new Set(tasks.value.map(({ taskId }) => taskId));
        tasks.value.push(...result.filter(({ taskId }) => !seen.has(taskId) && !removed.has(taskId)));
      }
      if (error.value?.action === "list") error.value = null;
    } catch (cause) {
      reportError(cause);
      if (!disposed && request === listRequest && before === sequence && !error.value)
        error.value = { action: "list", cause };
    } finally {
      if (!disposed && request === listRequest) loading.value = false;
    }
  }

  async function run(action, work) {
    if (busy.value || disposed) return false;
    const current = ++sequence;
    const valid = () => !disposed && current === sequence;
    busy.value = action;
    error.value = null;
    pollError.value = null;
    notice.value = "";
    try {
      return await work(valid);
    } catch (cause) {
      reportError(cause);
      if (valid()) {
        const validationErrors = cause?.details?.validationErrors;
        if (
          action === "publish" &&
          validationErrors?.length &&
          selected.value?.status === "DRAFT"
        ) {
          selected.value = { ...selected.value, validationErrors };
          reviewed.value = false;
        }
        error.value = { action, cause };
      }
      return false;
    } finally {
      if (valid()) busy.value = "";
    }
  }

  function saveInput(valid) {
    const task = selected.value;
    const payload = taskDraftPayload(editor.value, review.value);
    const request = task
      ? api.update(task.taskId, { ...payload, expectedRevision: task.revision })
      : api.create(payload);
    return request.then((response) => {
      if (!valid()) return false;
      // Never start an unassigned task if an older server dropped the user's selection.
      if (taskTargetId(response) !== taskTargetId(payload) || Boolean(response.bindByCode) !== Boolean(payload.bindByCode))
        throw Object.assign(new Error("Task customer was not saved"), { code: "TASK_TARGET_NOT_SAVED" });
      apply(response);
      return true;
    });
  }

  function save() {
    if (
      !editor.value.rows.length ||
      !dirty.value ||
      (selected.value && selected.value.status !== "DRAFT")
    )
      return false;
    return run("save", saveInput);
  }

  function importFile(load, { discardConfirmed = false } = {}) {
    if (hasDraft.value && !discardConfirmed && !discardAllowed()) return false;
    const taskName = !selected.value && !hasDraft.value ? editor.value.taskName : "";
    const target = !selected.value && !hasDraft.value ? taskTargetId(editor.value) : "";
    return run("file", async (valid) => {
      const input = await load();
      if (!valid() || !input) return false;
      reset();
      Object.assign(editor.value, input, { taskName });
      if (target && !input.bindByCode) chooseImportTarget(editor.value, target);
      return saveInput(valid);
    });
  }

  function open(taskId, { discardConfirmed = false } = {}) {
    if (!discardConfirmed && !discardAllowed()) return false;
    return run("open", async (valid) => {
      const task = await api.get(taskId);
      if (!valid()) return false;
      apply(task);
      return true;
    });
  }

  // "Start query" approves this preview. Saving a draft on its own never starts work.
  function startQuery() {
    if (busy.value || !hasDraft.value || !itemCount.value || issueCount.value ||
        (selected.value && selected.value.status !== "DRAFT")) return false;
    return submit(true);
  }

  function publish() {
    return canPublish.value && submit(false);
  }

  function submit(fromPreview) {
    const target = taskTargetId(editor.value);
    return run("publish", async (valid) => {
      if (fromPreview && dirty.value && !await saveInput(valid)) return false;
      if (!valid() || !selected.value || dirty.value || taskTargetId(selected.value) !== target) return false;
      const { taskId, revision } = selected.value;
      const approved = await confirmPublish(selected.value);
      if (
        !valid() ||
        !approved ||
        !taskMayPublish(selected.value, {
          dirty: dirty.value,
          reviewed: fromPreview || reviewed.value,
          issues: issueCount.value,
          items: itemCount.value
        })
      )
        return false;
      const task = await api.publish(taskId, revision);
      if (!valid()) return false;
      apply(task);
      notice.value = "published";
      return true;
    });
  }

  function cancel() {
    const task = selected.value;
    if (!taskRuns.has(task?.status) || task.status === "STOPPING") return false;
    return run("cancel", async (valid) => {
      if (!(await confirmTaskAction("cancel")) || !valid()) return false;
      const result = await api.cancel(task.taskId);
      if (!valid()) return false;
      apply(result);
      return true;
    });
  }

  function retry() {
    const task = selected.value;
    if (task?.status !== "COMPLETED" || !task.items?.some(({ status }) => status === "FAILED"))
      return false;
    return run("retry", async (valid) => {
      if (!(await confirmTaskAction("retry")) || !valid()) return false;
      const result = await api.retry(task.taskId);
      if (!valid()) return false;
      completed.delete(task.taskId);
      apply(result);
      return true;
    });
  }

  async function reloadSelected() {
    const task = selected.value;
    if (!task || disposed) return null;
    const current = sequence;
    try {
      const fresh = await api.get(task.taskId);
      if (disposed || current !== sequence || selected.value?.taskId !== task.taskId) return null;
      remember(fresh);
      selected.value = fresh;
      pollError.value = null;
      return fresh;
    } catch (cause) {
      reportError(cause);
      return null;
    }
  }

  function forget(taskId) {
    removed.add(taskId);
    completed.delete(taskId);
    tasks.value = tasks.value.filter((task) => task.taskId !== taskId);
    if (selected.value?.taskId === taskId) reset();
  }

  function remove() {
    const task = selected.value;
    if (!canDeleteShipmentTask(task)) return false;
    return run("delete", async (valid) => {
      if (!(await confirmDelete(task, dirty.value)) || !valid()) return false;
      try {
        await api.remove(task.taskId, task.status === "DRAFT" ? task.revision : undefined);
      } catch (cause) {
        if (!taskWasRemoved(cause)) throw cause;
        reportError(cause);
      }
      if (!valid()) return false;
      forget(task.taskId);
      return true;
    });
  }

  async function poll() {
    const task = selected.value;
    if (disposed || busy.value || globalThis.document?.hidden || !taskRuns.has(task?.status)) return;
    const before = sequence;
    try {
      const fresh = await api.get(task.taskId);
      if (disposed || before !== sequence) return;
      remember(fresh);
      selected.value = fresh;
      pollError.value = null;
    } catch (cause) {
      reportError(cause);
      if (!disposed && before === sequence) pollError.value = cause;
    }
  }

  function schedulePoll() {
    if (!disposed)
      pollTimer = scheduler.setTimeout(async () => {
        await poll();
        schedulePoll();
      }, 3500);
  }
  schedulePoll();
  onScopeDispose(() => {
    disposed = true;
    scheduler.clearTimeout(pollTimer);
  });

  return {
    tasks,
    selected,
    editor,
    dirty,
    hasDraft,
    reviewed,
    busy,
    loading,
    error,
    pollError,
    notice,
    review,
    itemCount,
    issueCount,
    canPublish,
    list,
    startNew,
    importFile,
    open,
    save,
    publish,
    startQuery,
    reloadSelected,
    cancel,
    retry,
    remove,
    forget
  };
}
