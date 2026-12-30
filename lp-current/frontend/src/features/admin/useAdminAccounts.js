// @ts-check
import { computed, nextTick, reactive, ref, shallowRef } from "vue";
import { adminErrorText, useAdminSessionGuard } from "./useAdminSessionGuard.js";

/** @param {string} role */
function externalRole(role) {
  return role === "OVERSEA_AGENT" || role === "CUSTOMER";
}

/** @param {string} password */
export function isStrongEmployeePassword(password) {
  const value = String(password || "");
  return value.length >= 6 && value.length <= 128 && /\S/.test(value);
}

/** @param {import("../../types/adminWorkflows").AdminAccountPorts} ports */
export function useAdminAccounts({
  currentUser,
  isHostBusy,
  services,
  feedback,
  t,
  translate,
  confirmDelete,
  writeClipboard,
  onUserUpdated
}) {
  /** @type {import("vue").Ref<import("../../types/adminWorkflows").AdminEmployee[]>} */
  const employees = ref([]);
  const employeeTotal = ref(0),
    employeePage = ref(1),
    employeePageSize = ref(20);
  const employeeDialogOpen = ref(false),
    employeeDialogError = ref("");
  /** @type {import("vue").Ref<string | number>} */
  const editingEmployeeId = ref("");
  const originalRole = ref(""), assigningRole = ref(false);
  const emptyForm = () => ({
    username: "",
    displayName: "",
    password: "",
    passwordConfirm: "",
    role: "BUSINESS",
    partyRole: "AGENT",
    status: "ACTIVE"
  });
  const employeeForm = reactive(emptyForm());
  const resetPasswordDialog = reactive({
    open: false,
    role: "",
    userId: /** @type {string | number} */ (""),
    username: "",
    pending: false,
    error: ""
  });
  const temporaryPasswordDialog = reactive({
    open: false,
    username: "",
    password: "",
    copied: false
  });
  const resetPasswordConfirmButtonRef = shallowRef(/** @type {HTMLElement | null} */ (null));
  const temporaryPasswordCopyButtonRef = shallowRef(/** @type {HTMLElement | null} */ (null));
  const pending = ref(false),
    reading = ref(0),
    copying = ref(false);
  const busy = computed(() => pending.value || reading.value > 0);
  const editingEmployeeIsSelf = computed(
    () => editingEmployeeId.value !== "" && originalRole.value !== "CUSTOMER" && isSelf(editingEmployeeId.value)
  );
  let readVersion = 0,
    credentialVersion = 0;
  /** @type {{ focus: () => void } | null} */
  let resetPasswordTrigger = null;
  const session = useAdminSessionGuard({ currentUser, invalidate });

  /** @param {string | number} id */
  function isSelf(id) {
    return String(id) === String(currentUser.value?.id);
  }
  function canStart() {
    return session.authorized() && !busy.value && !isHostBusy() && !temporaryPasswordDialog.open;
  }
  function clearEditor() {
    employeeDialogOpen.value = false;
    originalRole.value = "";
    assigningRole.value = false;
    editingEmployeeId.value = "";
    employeeDialogError.value = "";
    Object.assign(employeeForm, emptyForm());
  }
  function clearReset() {
    Object.assign(resetPasswordDialog, {
      open: false,
      role: "",
      userId: "",
      username: "",
      pending: false,
      error: ""
    });
  }
  function clearResult() {
    credentialVersion++;
    copying.value = false;
    Object.assign(temporaryPasswordDialog, {
      open: false,
      username: "",
      password: "",
      copied: false
    });
  }
  function invalidate() {
    readVersion++;
    clearEditor();
    clearReset();
    clearResult();
    resetPasswordTrigger = null;
    pending.value = false;
    reading.value = 0;
    employees.value = [];
    employeeTotal.value = 0;
    employeePage.value = 1;
    employeePageSize.value = 20;
  }
  /** @param {number | null} context */
  function restoreFocus(context) {
    const trigger = resetPasswordTrigger;
    resetPasswordTrigger = null;
    void nextTick(() => {
      if (session.current(context)) trigger?.focus();
    });
  }
  /** @param {unknown} error */
  function friendlyAdminError(error) {
    const raw = adminErrorText(error, t("admin.employee.errorFallback"));
    if (/Customer name\/account|Customer name must contain|letters, numbers, dots/i.test(raw))
      return t("customers.usernameRule");
    if (/Customer name must be 1-80|display name must/i.test(raw))
      return t("customers.displayNameRule");
    if (/Password must be \d+-\d+|password must contain/i.test(raw))
      return t("customers.passwordRule");
    return translate(raw);
  }
  /** @param {unknown} error @param {boolean} [popup] */
  function report(error, popup = false) {
    return feedback.error(friendlyAdminError(error), {
      popup
    });
  }

  async function loadEmployeePage() {
    const context = session.capture();
    if (context === null) return false;
    const version = ++readVersion,
      page = employeePage.value,
      size = employeePageSize.value;
    const current = () =>
      session.current(context) &&
      version === readVersion &&
      page === employeePage.value &&
      size === employeePageSize.value;
    reading.value++;
    try {
      const data = await services.fetchEmployees({ page: page - 1, size });
      if (!current()) return false;
      employees.value = Array.isArray(data?.items) ? data.items : [];
      employeeTotal.value = Number(data?.total || 0);
      return true;
    } catch (error) {
      feedback.handled(error);
      if (current()) throw error;
      return false;
    } finally {
      if (session.current(context)) reading.value--;
    }
  }

  /** @param {import("../../types/adminWorkflows").AdminEmployee | null} [user]
   * @param {string} [initialRole] @param {boolean} [assign] */
  function openEmployeeDialog(user = null, initialRole = "BUSINESS", assign = false) {
    if (!canStart() || resetPasswordDialog.open) return false;
    clearEditor();
    editingEmployeeId.value = user?.id ?? "";
    originalRole.value = user?.role || "";
    assigningRole.value = assign;
    const role = user?.role || (["ADMIN", "OVERSEA_AGENT", "CUSTOMER"].includes(initialRole) ? initialRole : "BUSINESS");
    Object.assign(employeeForm, {
      username: user?.username || "",
      displayName: user?.displayName || "",
      role,
      partyRole: role === "CUSTOMER" ? (user ? user.partyRole || "" : "SHIPPER") : "AGENT",
      status: user?.status || "ACTIVE"
    });
    employeeDialogOpen.value = true;
    return true;
  }
  function closeEmployeeDialog() {
    if (pending.value) return false;
    clearEditor();
    return true;
  }

  /** @param {() => Promise<unknown>} action @param {number} context @param {boolean} [popup] */
  async function runWrite(action, context, popup = false) {
    pending.value = true;
    feedback.clear();
    try {
      const result = await action();
      return result !== false && session.current(context);
    } catch (error) {
      feedback.handled(error);
      if (session.current(context)) await report(error, popup);
      return false;
    } finally {
      if (session.current(context)) pending.value = false;
    }
  }
  /** A committed write remains successful if its subsequent list refresh fails. @param {number} context */
  async function refreshAfterWrite(context, role = "") {
    if (!session.current(context)) return;
    try {
      if (role === "CUSTOMER" && services.external) await services.external.reloadCustomers();
      else await loadEmployeePage();
    } catch (error) {
      if (session.current(context))
        await feedback.error(t("adminWorkflow.savedRefreshFailed"), { popup: true });
    }
  }

  async function handleSaveEmployee() {
    if (!canStart() || !employeeDialogOpen.value) return false;
    const context = session.capture();
    if (context === null) return false;
    employeeDialogError.value = "";
    const id = editingEmployeeId.value,
      editing = id !== "",
      form = { ...employeeForm };
    const external = externalRole(form.role);
    if (external ? !services.external : !["ADMIN", "BUSINESS"].includes(form.role)) return false;
    if (editing && originalRole.value !== form.role && (external || externalRole(originalRole.value))) return false;
    if (editingEmployeeIsSelf.value && (form.role !== originalRole.value || form.status !== "ACTIVE")) return false;
    const suppliedPassword = Boolean(form.password || form.passwordConfirm);
    if (editingEmployeeIsSelf.value && suppliedPassword) {
      employeeDialogError.value = t("admin.employee.selfPasswordEditHint");
      return false;
    }
    if ((!editing || suppliedPassword) && !isStrongEmployeePassword(form.password)) {
      employeeDialogError.value = t("admin.employee.passwordRuleError");
      return false;
    }
    if ((!editing || suppliedPassword) && form.password !== form.passwordConfirm) {
      employeeDialogError.value = t("admin.employee.passwordMismatch");
      return false;
    }
    if (external && services.external) {
      const service = services.external;
      return runWrite(async () => {
        await service.save(id, form);
        if (!session.current(context)) return;
        clearEditor();
        feedback.success(t(editing ? "admin.employee.saved" : "admin.employee.created"));
        await refreshAfterWrite(context, form.role);
      }, context, true);
    }
    /** @type {import("../../types/adminWorkflows").AdminEmployeePayload} */
    const payload = {
      displayName: form.displayName,
      role: form.role,
      partyRole: "AGENT",
      status: form.status,
      password: form.password || null
    };
    if (!editing) payload.username = form.username;
    return runWrite(
      async () => {
        const updated = editing
          ? await services.updateEmployee(id, payload)
          : await services.createEmployee(payload);
        if (!session.current(context)) return;
        clearEditor();
        if (editing && isSelf(id)) onUserUpdated(updated);
        if (!session.current(context)) return;
        feedback.success(t(editing ? "admin.employee.saved" : "admin.employee.created"));
        await refreshAfterWrite(context);
      },
      context,
      true
    );
  }

  /** @param {import("../../types/adminWorkflows").AdminEmployee} user @param {{ currentTarget?: EventTarget | null }} [event] */
  function openResetPasswordDialog(user, event) {
    if (!canStart() || employeeDialogOpen.value || user?.id == null || (user.role !== "CUSTOMER" && isSelf(user.id)))
      return false;
    const target = event?.currentTarget;
    resetPasswordTrigger =
      target && "focus" in target && typeof target.focus === "function"
        ? /** @type {HTMLElement} */ (target)
        : null;
    Object.assign(resetPasswordDialog, {
      open: true,
      userId: user.id,
      role: user.role,
      username: user.username || user.displayName || "",
      pending: false,
      error: ""
    });
    const context = session.capture();
    void nextTick(() => {
      if (session.current(context) && resetPasswordDialog.open)
        resetPasswordConfirmButtonRef.value?.focus();
    });
    return true;
  }
  function closeResetPasswordDialog() {
    if (pending.value) return false;
    clearReset();
    restoreFocus(session.capture());
    return true;
  }
  async function confirmResetPassword() {
    if (!canStart() || !resetPasswordDialog.open || (resetPasswordDialog.role !== "CUSTOMER" && isSelf(resetPasswordDialog.userId)))
      return false;
    const context = session.capture();
    if (context === null) return false;
    const id = resetPasswordDialog.userId,
      username = resetPasswordDialog.username;
    pending.value = true;
    resetPasswordDialog.pending = true;
    resetPasswordDialog.error = "";
    feedback.clear();
    try {
      const response = externalRole(resetPasswordDialog.role)
        ? await services.external?.reset(id, resetPasswordDialog.role)
        : await services.resetEmployeePassword(id);
      if (!session.current(context)) return false;
      const password = String(response?.temporaryPassword ?? "");
      if (!password) throw Error(t("admin.employee.temporaryPasswordMissing"));
      clearReset();
      clearResult();
      Object.assign(temporaryPasswordDialog, { open: true, username, password });
      feedback.success(t("admin.employee.resetPasswordSuccess", { username }));
      await nextTick();
      if (session.current(context) && temporaryPasswordDialog.open)
        temporaryPasswordCopyButtonRef.value?.focus();
      return true;
    } catch (error) {
      feedback.handled(error);
      if (session.current(context))
        resetPasswordDialog.error = translate(
          adminErrorText(error, t("admin.employee.errorFallback"))
        );
      return false;
    } finally {
      if (session.current(context)) {
        pending.value = false;
        resetPasswordDialog.pending = false;
      }
    }
  }
  async function copyTemporaryPassword() {
    const context = session.capture(),
      version = credentialVersion;
    if (context === null || !temporaryPasswordDialog.open || copying.value) return false;
    copying.value = true;
    const current = () =>
      session.current(context) && version === credentialVersion && temporaryPasswordDialog.open;
    try {
      await writeClipboard(temporaryPasswordDialog.password);
      if (!current()) return false;
      temporaryPasswordDialog.copied = true;
      return true;
    } catch {
      if (current())
        await feedback.error(t("admin.employee.copyTemporaryPasswordFailed"), { popup: true });
      return false;
    } finally {
      if (current()) copying.value = false;
    }
  }
  function closeTemporaryPasswordDialog() {
    clearResult();
    restoreFocus(session.capture());
  }

  /** @param {import("../../types/adminWorkflows").AdminEmployee} user */
  async function toggleEmployee(user) {
    if (
      !canStart() ||
      employeeDialogOpen.value ||
      resetPasswordDialog.open ||
      user?.id == null ||
      (user.role !== "CUSTOMER" && isSelf(user.id))
    )
      return false;
    const context = session.capture();
    if (context === null) return false;
    const id = user.id,
      status = user.status === "ACTIVE" ? "DISABLED" : "ACTIVE";
    const payload = {
      displayName: user.displayName || "",
      role: user.role,
      partyRole: "AGENT",
      status
    };
    return runWrite(async () => {
      if (externalRole(user.role)) {
        if (!services.external) return false;
        await services.external.toggle(user, status);
      } else await services.updateEmployee(id, payload);
      if (!session.current(context)) return;
      feedback.success(
        t(status === "ACTIVE" ? "adminWorkflow.employeeEnabled" : "adminWorkflow.employeeDisabled")
      );
      await refreshAfterWrite(context, user.role);
    }, context);
  }
  /** @param {import("../../types/adminWorkflows").AdminEmployee} user */
  async function handleDeleteEmployee(user) {
    if (
      !canStart() ||
      employeeDialogOpen.value ||
      resetPasswordDialog.open ||
      user?.id == null ||
      isSelf(user.id)
    )
      return false;
    const context = session.capture();
    if (context === null) return false;
    const captured = { ...user },
      page = employeePage.value;
    return runWrite(
      async () => {
        if (!(await confirmDelete(captured)) || !session.current(context)) return false;
        if (captured.role === "OVERSEA_AGENT") {
          if (!services.external) return false;
          await services.external.deleteAgent(captured.id);
        } else await services.deleteEmployee(captured.id);
        if (!session.current(context)) return;
        if (employeePage.value === page && employees.value.length === 1 && page > 1)
          employeePage.value--;
        feedback.success(t("adminWorkflow.employeeDeleted"));
        await refreshAfterWrite(context);
      },
      context,
      true
    );
  }
  /** @param {number} page */
  async function changeEmployeePage(page) {
    const context = session.capture();
    if (
      context === null ||
      busy.value ||
      isHostBusy() ||
      !Number.isInteger(page) ||
      page < 1 ||
      page === employeePage.value
    )
      return false;
    employeePage.value = page;
    employees.value = [];
    try {
      return await loadEmployeePage();
    } catch (error) {
      if (session.current(context))
        await feedback.error(friendlyAdminError(error));
      return false;
    }
  }
  return {
    changeEmployeePage,
    employees,
    employeeTotal,
    employeePage,
    employeePageSize,
    employeeDialogOpen,
    assigningRole,
    originalRole,
    editingEmployeeId,
    employeeDialogError,
    employeeForm,
    editingEmployeeIsSelf,
    resetPasswordDialog,
    temporaryPasswordDialog,
    resetPasswordConfirmButtonRef,
    temporaryPasswordCopyButtonRef,
    busy,
    copying,
    loadEmployeePage,
    openEmployeeDialog,
    closeEmployeeDialog,
    handleSaveEmployee,
    openResetPasswordDialog,
    closeResetPasswordDialog,
    confirmResetPassword,
    copyTemporaryPassword,
    closeTemporaryPasswordDialog,
    toggleEmployee,
    handleDeleteEmployee
  };
}
