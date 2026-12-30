<script setup lang="ts">
import WorkspaceDialogTransition from "../../components/workspace/WorkspaceDialogTransition.vue";
import { Close, InfoFilled } from "@element-plus/icons-vue";
import { accessCopy as c, roleKeys } from "./adminAccessCopy.js";
import { isValidAgentUsername, isValidAgentDisplayName } from "../agents/agentImport.js";
import { computed, ref, watch } from "vue";
import { useDialogFocus } from "../../composables/useDialogFocus.js";
import type { AdminAccountWorkflow, AdminWorkflowPorts } from "../../types/adminWorkflows";
const props = defineProps<{
  workflow: AdminAccountWorkflow;
  busy: boolean;
  t: AdminWorkflowPorts["t"];
  statusText: (status: string) => string;
}>();
const {
  assigningRole,
  originalRole,
  employeeDialogOpen,
  editingEmployeeId,
  employeeDialogError,
  employeeForm,
  editingEmployeeIsSelf,
  resetPasswordDialog,
  temporaryPasswordDialog,
  resetPasswordConfirmButtonRef,
  temporaryPasswordCopyButtonRef,
  copying,
  closeEmployeeDialog,
  handleSaveEmployee,
  closeResetPasswordDialog,
  confirmResetPassword,
  copyTemporaryPassword,
  closeTemporaryPasswordDialog
} = props.workflow;
const editing = computed(() => editingEmployeeId.value !== "");
const loading = computed(() => props.busy);
const external = computed(() => ["CUSTOMER", "OVERSEA_AGENT"].includes(employeeForm.role));
const choices = computed(() => editing.value
  ? (external.value || editingEmployeeIsSelf.value ? [originalRole.value] : ["BUSINESS", "ADMIN"])
  : roleKeys);
const label = (key: string) => c.value[key as keyof typeof c.value] || key;
function chooseRole(role: string) {
  if (loading.value || !choices.value.includes(role)) return;
  employeeForm.role = role;
  employeeForm.partyRole = role === "CUSTOMER" ? "SHIPPER" : "AGENT";
  employeeDialogError.value = "";
}
function submit() {
  if (!editing.value && employeeForm.role !== "CUSTOMER" && employeeForm.password.length < 12) {
    employeeDialogError.value = c.value.rule;
    return;
  }
  if (employeeForm.role === "OVERSEA_AGENT" && !editing.value && !isValidAgentUsername(employeeForm.username)) {
    employeeDialogError.value = props.t("customers.agentUsernameRule");
    return;
  }
  if (employeeForm.role === "OVERSEA_AGENT" && !isValidAgentDisplayName(employeeForm.displayName)) {
    employeeDialogError.value = props.t("admin.users.agentNameRule");
    return;
  }
  void handleSaveEmployee();
}
const editorElement = ref<HTMLElement | null>(null);
const resetElement = ref<HTMLElement | null>(null);
const resultElement = ref<HTMLElement | null>(null);
const editorFocus = useDialogFocus({
  dialogElement: editorElement,
  isOpen: () => employeeDialogOpen.value,
  isBusy: () => props.busy,
  close: closeEmployeeDialog
});
const resetFocus = useDialogFocus({
  dialogElement: resetElement,
  isOpen: () => resetPasswordDialog.open,
  isBusy: () => resetPasswordDialog.pending,
  close: closeResetPasswordDialog
});
const resultFocus = useDialogFocus({
  dialogElement: resultElement,
  isOpen: () => temporaryPasswordDialog.open,
  isBusy: () => false,
  close: closeTemporaryPasswordDialog
});
// Disabling the copy action can move browser focus to body. Restore only after
// this result's copy ends, and never steal focus from another dialog or field.
watch(
  copying,
  (active) => {
    if (!active && temporaryPasswordDialog.open && document.activeElement === document.body)
      temporaryPasswordCopyButtonRef.value?.focus({ preventScroll: true });
  },
  { flush: "post" }
);
</script>
<template>
  <WorkspaceDialogTransition
    ><div v-if="employeeDialogOpen" class="modal-backdrop">
      <div
        class="modal employee-modal workspace-modal--form"
        ref="editorElement"
        role="dialog"
        aria-modal="true"
        aria-labelledby="employee-dialog-title"
        tabindex="-1"
        :aria-busy="loading"
        @keydown="editorFocus.onDialogKeydown"
      >
        <header class="account-editor-head" data-i18n-ignore>
          <h2 id="employee-dialog-title">{{ assigningRole ? c.assign : editing ? c.editUser : c.create }}</h2>
          <button type="button" :disabled="loading" :aria-label="t('common.close')" @click="closeEmployeeDialog">
            <el-icon><Close /></el-icon>
          </button>
        </header>
        <form class="employee-dialog-form" data-i18n-ignore @submit.prevent="submit" @input="employeeDialogError = ''">
          <fieldset class="role-choice">
            <legend>{{ c.role }}</legend>
            <div>
              <label v-for="role in choices" :key="role" :class="{ chosen: employeeForm.role === role }">
                <input type="radio" name="role" :value="role" :checked="employeeForm.role === role"
                  :disabled="loading || choices.length === 1" @change="chooseRole(role)" />
                {{ label(role) }}
              </label>
            </div>
          </fieldset>
          <label class="editor-field">
            <span>{{ c.username }}</span>
            <input v-model.trim="employeeForm.username" required maxlength="64" autocomplete="off"
              :disabled="editing || loading" :placeholder="c.accountHint" />
          </label>
          <label class="editor-field">
            <span>{{ c.name }}</span>
            <input v-model.trim="employeeForm.displayName" required maxlength="80" autocomplete="off"
              :disabled="assigningRole || loading" :placeholder="c.nameHint" />
          </label>
          <template v-if="employeeForm.role === 'CUSTOMER' && employeeForm.partyRole">
            <label class="editor-field">
              <span>{{ c.type }}</span>
              <select v-model="employeeForm.partyRole" :disabled="loading">
                <option value="SHIPPER">{{ c.SHIPPER }}</option>
                <option value="CONSIGNEE">{{ c.CONSIGNEE }}</option>
              </select>
            </label>
          </template>
          <template v-if="!editing || (!external && !assigningRole && !editingEmployeeIsSelf)">
            <label class="editor-field">
              <span>{{ editing ? t("admin.employee.newPassword") : c.pass }}</span>
              <input v-model="employeeForm.password" type="password" autocomplete="new-password"
                :required="!editing" minlength="6" maxlength="128"
                :disabled="loading" :placeholder="editing ? t('admin.employee.newPasswordPlaceholder') : employeeForm.role === 'CUSTOMER' ? c.customerRule : c.rule" />
            </label>
            <label class="editor-field">
              <span>{{ c.repeat }}</span>
              <input v-model="employeeForm.passwordConfirm" type="password" autocomplete="new-password"
                :required="!editing || !!employeeForm.password" maxlength="128" :disabled="loading"
                :placeholder="t('admin.employee.confirmPasswordPlaceholder')" />
            </label>
          </template>
          <label v-if="editing && !assigningRole" class="editor-field">
            <span>{{ c.status }}</span>
            <select v-model="employeeForm.status" :disabled="loading || editingEmployeeIsSelf">
              <option value="ACTIVE">{{ c.ACTIVE }}</option>
              <option value="DISABLED">{{ c.DISABLED }}</option>
            </select>
          </label>
          <p class="admin-hint">
            <el-icon><InfoFilled /></el-icon>
            {{ editingEmployeeIsSelf ? c.self : employeeForm.role === 'ADMIN' ? c.adminHint :
              !editing ? c.activeHint : external ? c.fixed : c.roleHint }}
          </p>
          <p v-if="employeeDialogError" class="employee-dialog-error" role="alert">{{ employeeDialogError }}</p>
          <div class="modal-actions">
            <button type="button" :disabled="loading" @click="closeEmployeeDialog">{{ c.cancel }}</button>
            <button class="primary" type="submit" :disabled="loading || (assigningRole && employeeForm.role === originalRole)">
              {{ editing ? c.save : c.create }}
            </button>
          </div>
        </form>
      </div>
    </div></WorkspaceDialogTransition
  >

  <WorkspaceDialogTransition
    ><div
      v-if="resetPasswordDialog.open"
      class="modal-backdrop"
      @click.self="closeResetPasswordDialog"
    >
      <div
        class="modal reset-password-modal workspace-modal--form"
        ref="resetElement"
        :aria-busy="resetPasswordDialog.pending"
        role="dialog"
        aria-modal="true"
        aria-labelledby="reset-password-dialog-title"
        aria-describedby="reset-password-dialog-description"
        tabindex="-1"
        @keydown="resetFocus.onDialogKeydown"
      >
        <header>
          <div>
            <p>SECURITY ACTION</p>
            <h2 id="reset-password-dialog-title">{{ t("admin.employee.resetPassword") }}</h2>
          </div>
          <button
            type="button"
            :aria-label="t('common.close')"
            :disabled="resetPasswordDialog.pending"
            @click="closeResetPasswordDialog"
          >
            <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">
              <path d="M6 6l12 12M18 6 6 18" />
            </svg>
          </button>
        </header>
        <div class="reset-password-confirmation">
          <div class="reset-password-account">
            <span aria-hidden="true">
              <svg viewBox="0 0 24 24" focusable="false">
                <path d="M12 3 5 6v5c0 4.6 2.8 8.8 7 10 4.2-1.2 7-5.4 7-10V6l-7-3Z" />
                <path d="M9.5 12.2 11.2 14l3.6-4" />
              </svg>
            </span>
            <strong>{{ resetPasswordDialog.username }}</strong>
          </div>
          <p id="reset-password-dialog-description">
            {{
              t("admin.employee.resetPasswordConfirm", { username: resetPasswordDialog.username })
            }}
          </p>
          <div class="reset-password-security-note">
            {{ t("admin.employee.temporaryPasswordWarning") }}
          </div>
          <p v-if="resetPasswordDialog.error" class="reset-password-error" role="alert">
            {{ resetPasswordDialog.error }}
          </p>
        </div>
        <div class="modal-actions reset-password-actions">
          <button
            type="button"
            :disabled="resetPasswordDialog.pending"
            @click="closeResetPasswordDialog"
          >
            {{ t("common.cancel") }}
          </button>
          <button
            ref="resetPasswordConfirmButtonRef"
            class="primary"
            type="button"
            :disabled="resetPasswordDialog.pending"
            @click="confirmResetPassword"
          >
            {{
              resetPasswordDialog.pending
                ? `${t("admin.employee.resetPassword")}…`
                : t("admin.employee.resetPassword")
            }}
          </button>
        </div>
      </div>
    </div></WorkspaceDialogTransition
  >

  <WorkspaceDialogTransition
    ><div v-if="temporaryPasswordDialog.open" class="modal-backdrop">
      <div
        class="modal temporary-password-modal workspace-modal--form"
        ref="resultElement"
        tabindex="-1"
        @keydown="resultFocus.onDialogKeydown"
        role="dialog"
        aria-modal="true"
        aria-labelledby="temporary-password-dialog-title"
        aria-describedby="temporary-password-dialog-description"
      >
        <header>
          <div>
            <p>RESET CREDENTIAL</p>
            <h2 id="temporary-password-dialog-title">
              {{ t("admin.employee.temporaryPasswordTitle") }}
            </h2>
          </div>
          <button
            type="button"
            :aria-label="t('common.close')"
            @click="closeTemporaryPasswordDialog"
          >
            <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">
              <path d="M6 6l12 12M18 6 6 18" />
            </svg>
          </button>
        </header>
        <div class="temporary-password-content">
          <p id="temporary-password-dialog-description">
            {{
              t("admin.employee.temporaryPasswordDescription", {
                username: temporaryPasswordDialog.username
              })
            }}
          </p>
          <code>{{ temporaryPasswordDialog.password }}</code>
          <strong>{{ t("admin.employee.temporaryPasswordWarning") }}</strong>
        </div>
        <div class="modal-actions">
          <button
            ref="temporaryPasswordCopyButtonRef"
            :disabled="copying"
            type="button"
            @click="copyTemporaryPassword"
          >
            {{
              t(
                temporaryPasswordDialog.copied
                  ? "admin.employee.temporaryPasswordCopied"
                  : "admin.employee.copyTemporaryPassword"
              )
            }}
          </button>
          <button class="primary" type="button" @click="closeTemporaryPasswordDialog">
            {{ t("admin.employee.temporaryPasswordStored") }}
          </button>
        </div>
      </div>
    </div></WorkspaceDialogTransition
  >
</template>
<style scoped src="./adminEmployeeDialogStyles.css"></style>

<style scoped src="../../components/workspace/workspaceDialogStyles.css"></style>
