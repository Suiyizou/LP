<template>
  <div data-i18n-ignore>
    <Teleport to="body"
      ><WorkspaceDialogTransition
        ><div
          v-if="passwordResetResult.open"
          class="customer-code-overlay"
          role="presentation"
          @keydown="onDialogKeydown"
          @click.self="closePasswordResetResult"
        >
          <section
            class="business-comp-dialog customer-code-dialog password-result-dialog workspace-modal--confirm"
            ref="dialogElement"
            tabindex="-1"
            role="dialog"
            :aria-busy="false"
            aria-modal="true"
            :aria-label="t('customers.passwordResetResultTitle')"
          >
            <span class="customer-code-kicker">{{ t("customers.dialogKickerSecureReset") }}</span>
            <h2>{{ t("customers.passwordResetResultTitle") }}</h2>
            <p>{{ t("customers.passwordResetResultHint") }}</p>
            <dl class="password-result-grid">
              <div>
                <dt>{{ t("customers.username") }}</dt>
                <dd>{{ passwordResetResult.username }}</dd>
              </div>
              <div>
                <dt>{{ t("customers.newPassword") }}</dt>
                <dd>
                  <code>{{ passwordResetResult.password }}</code>
                </dd>
              </div>
            </dl>
            <div class="customer-dialog-actions">
              <button
                type="button"
                :disabled="passwordResetResult.copying"
                @click="copyPasswordResetResult"
              >
                {{
                  passwordResetResult.copied
                    ? t("customers.copied")
                    : t("customers.copyCredentials")
                }}
              </button>
              <button
                class="customer-access-primary"
                type="button"
                @click="closePasswordResetResult"
              >
                {{ t("customers.close") }}
              </button>
            </div>
          </section>
        </div></WorkspaceDialogTransition
      ></Teleport
    >
  </div>
</template>
<script setup lang="ts">
import WorkspaceDialogTransition from "../../../components/workspace/WorkspaceDialogTransition.vue";
import { toRefs, ref } from "vue";
import { useI18n } from "vue-i18n";
import { useModulePages } from "../../moduleContext.js";
import { useDialogFocus } from "../../../composables/useDialogFocus.js";
const { t } = useI18n();
const workspace = useModulePages("customers").passwordResultDialog;
const { passwordResetResult } = toRefs(workspace.state);
const actions = workspace.actions;
const { closePasswordResetResult, copyPasswordResetResult } = actions;
const dialogElement = ref(null);
const { onDialogKeydown } = useDialogFocus({
  dialogElement,
  isOpen: () => Boolean(passwordResetResult.value.open),
  isBusy: () => Boolean(false),
  close: closePasswordResetResult
});
</script>
<style scoped src="../../shared/styles/businessDialogs.css"></style>
<style scoped>
.password-result-grid code {
  color: var(--color-primary);
  font:
    500 var(--text-body)/1.5 ui-monospace,
    SFMono-Regular,
    Consolas,
    monospace;
}
.password-result-grid {
  display: grid !important;
  gap: 0 !important;
  margin: 0;
}
.password-result-grid > div {
  display: grid;
  grid-template-columns: 110px minmax(0, 1fr);
  gap: 12px;
  padding: 11px 12px;
  font-size: var(--text-body);
  background: var(--color-sheet);
}
.password-result-grid > div + div {
  border-top: 1px solid var(--color-border);
}
.password-result-grid dt {
  color: var(--color-muted);
  font-weight: 500;
}
.password-result-grid dd {
  margin: 0;
  color: var(--color-primary);
  font-weight: 500;
  overflow-wrap: anywhere;
}
</style>

<style scoped src="../../../components/workspace/workspaceDialogStyles.css"></style>
