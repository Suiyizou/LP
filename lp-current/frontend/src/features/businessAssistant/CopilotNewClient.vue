<script setup>
import { computed, nextTick, onDeactivated, onScopeDispose, reactive, ref, watch } from "vue";
import { useI18n } from "vue-i18n";
import { CircleCheck, Lock, User } from "@element-plus/icons-vue";
import { identityView } from "../../services/identityCenter.js";
import { markApiErrorHandled } from "../../services/apiClient.js";
import { createBusinessCustomer } from "../../services/businessCustomerApi.js";
import { readCustomerProfile } from "../../services/customerDirectoryContract.ts";
import { canManageCustomers, ChangeError } from "./copilotChange.js";
import { reviewClient, createOneClient } from "./copilotChangeClient.js";
import { newClientCopy } from "../../i18n/copilotNewClient.js";

const props = defineProps({ job: { type:Object, required:true }, disabled:Boolean });
const emit = defineEmits(["align"]);
const { locale } = useI18n();
const c = computed(() => newClientCopy[locale.value.startsWith("en") ? "en" : "zh"]);
const job = props.job;
const owner = identityView();
const allowed = canManageCustomers(owner);
const fresh = () => ({ displayName:"", username:"", userCode:"", partyRole:"SHIPPER", contactEmail:"", remark:"" });
const fields = reactive(fresh());
const secretInput = ref(null);
const preview = ref(null), error = ref(""), checked = ref(false);
const blocked = computed(() => !!(props.disabled || job.cancelled || job.creatingClient || job.newClientReceipt || job.creationUnknown));
let gone = false;
function current() {
  const v = identityView();
  return !gone && !job.cancelled && props.job === job && (!props.disabled||job.saving) && allowed && v?.version === owner.version &&
    v?.subject === owner.subject && v?.role === owner.role ? v : null;
}
function wipe() {
  if (secretInput.value) secretInput.value.value = "";
}
function reset() {
  wipe();
  Object.assign(fields, fresh());
  checked.value = false;
  preview.value = null;
  error.value = "";
}
onScopeDispose(() => { gone=true; reset(); });
onDeactivated(reset);
watch(()=>job.cancelled, value=>{if(value) reset();});
const adjust = () => nextTick(() => { if (!gone) emit("align"); });
function review() {
  if (blocked.value || preview.value) return;
  if (!canManageCustomers(current())) { reset(); error.value="denied"; return; }
  try {
    preview.value = reviewClient(fields, secretInput.value?.value);
    checked.value = false;
    error.value = "";
  } catch (e) { error.value = e instanceof ChangeError ? e.message : "rejected"; }
  adjust();
}
async function confirm() {
  if (blocked.value || !checked.value || !preview.value) return;
  job.saving=true;
  try {
    // Only the request body receives the initial password. Never add it to a message or job.
    const pending = createOneClient({
      current, checked: checked.value, fields, secret:secretInput.value?.value,
      preview:preview.value, job, send:createBusinessCustomer, read:readCustomerProfile
    });
    wipe();
    await pending;
    reset();
  } catch (e) {
    markApiErrorHandled(e);
    checked.value=false;
    preview.value=null;
    if (job.creationUnknown) reset();
    else if (e instanceof ChangeError) error.value=e.message;
    else if (e.status===409) error.value="conflict";
    else if ([401,403].includes(e.status)) { reset(); error.value="denied"; }
    else error.value="rejected";
  } finally { job.saving=false; adjust(); }
}
</script>

<template>
  <section class="lp-change new-client" :aria-label="c.title" :aria-busy="!!job.creatingClient" @keydown.stop>
    <header>
      <el-icon><CircleCheck v-if="job.newClientReceipt"/><Lock v-else-if="preview"/><User v-else/></el-icon>
      <strong>{{ job.newClientReceipt ? c.done : c.title }}</strong>
      <small v-if="!job.newClientReceipt && !job.creationUnknown && allowed">{{ preview ? c.check : c.edit }}</small>
    </header>
    <p v-if="!allowed" role="alert">{{ c.denied }}</p>
    <p v-else-if="job.cancelled && !job.newClientReceipt && !job.creationUnknown" role="status">{{ c.cancelled }}</p>
    <template v-else-if="job.newClientReceipt || job.creationUnknown">
      <p v-if="job.creationUnknown" role="alert">{{ c.unknown }}</p>
      <template v-else>
        <dl role="status">
          <dt>{{ c.name }}</dt><dd>{{ job.newClientReceipt.displayName }}</dd>
          <dt>{{ c.login }}</dt><dd>{{ job.newClientReceipt.username }}</dd>
        </dl>
        <p>{{ c.identity }}</p>
        <p>{{ c.reminder }}</p>
      </template>
      <RouterLink :to="{name:'business-customers'}">{{ c.open }} ↗</RouterLink>
    </template>
    <template v-else>
      <form v-show="!preview" novalidate autocomplete="off" @submit.prevent="review">
        <fieldset :disabled="blocked || !!preview">
          <label>{{ c.name }} *
            <input v-model.trim="fields.displayName" required minlength="1" maxlength="80"/>
          </label>
          <label>{{ c.login }} *
            <input v-model.trim="fields.username" required minlength="1" maxlength="64" autocomplete="off" :placeholder="c.userHint"/>
          </label>
          <label>{{ c.code }} *
            <input v-model.trim="fields.userCode" required minlength="6" maxlength="10" :placeholder="c.codeHint" spellcheck="false"/>
          </label>
          <label>{{ c.role }} *
            <select v-model="fields.partyRole" required>
              <option value="SHIPPER">{{ c.roleShipper }}</option><option value="CONSIGNEE">{{ c.roleConsignee }}</option>
            </select>
          </label>
          <label>{{ c.password }} *
            <input ref="secretInput" type="password" minlength="6" maxlength="128" autocomplete="new-password" required
              :placeholder="c.passwordHint" spellcheck="false" @copy.prevent @cut.prevent/>
          </label>
          <label>{{ c.email }}
            <input v-model.trim="fields.contactEmail" type="email" maxlength="254" autocomplete="off"/>
          </label>
          <label class="wide">{{ c.remark }}
            <textarea v-model="fields.remark" rows="2" maxlength="500"/>
          </label>
        </fieldset>
        <p>{{ c.privacy }}</p>
        <p v-if="error" role="alert">{{ c[error] }}</p>
        <footer>
          <button type="button" :disabled="blocked" @click="reset">{{ c.clear }}</button>
          <button type="submit" class="go" :disabled="blocked">{{ c.review }}</button>
        </footer>
      </form>
      <template v-if="preview">
        <dl>
          <dt>{{ c.name }}</dt><dd>{{ preview.displayName }}</dd>
          <dt>{{ c.login }}</dt><dd>{{ preview.username }}</dd>
          <dt>{{ c.role }}</dt><dd>{{ preview.partyRole==='SHIPPER'?c.roleShipper:c.roleConsignee }}</dd>
          <dt>{{ c.code }}</dt><dd>{{ preview.clientCode }}</dd>
          <dt>{{ c.password }}</dt><dd>{{ c.filled }}</dd>
          <template v-if="preview.contactEmail"><dt>{{ c.email }}</dt><dd>{{ preview.contactEmail }}</dd></template>
          <template v-if="preview.remark"><dt>{{ c.remark }}</dt><dd>{{ preview.remark }}</dd></template>
        </dl>
        <p>{{ c.identity }}</p>
        <label class="check-line"><input v-model="checked" type="checkbox" :disabled="blocked"/>{{ c.checked }}</label>
        <footer>
          <button type="button" :disabled="blocked" @click="checked=false;preview=null;adjust()">{{ c.back }}</button>
          <button type="button" class="go" :disabled="blocked || !checked" @click="confirm">{{ job.creatingClient ? c.loading : c.confirm }}</button>
        </footer>
      </template>
    </template>
  </section>
</template>

<style scoped src="./copilotChange.css"></style>
<style scoped>
.new-client form,.new-client fieldset,.new-client fieldset label{display:grid;min-width:0;gap:12px}
.new-client form{grid-template-columns:minmax(0,1fr)}
.new-client fieldset{margin:0;padding:0;border:0;grid-template-columns:repeat(2,minmax(0,1fr))}
.new-client fieldset label{gap:5px;font-size:13px;color:#526988;grid-template-columns:minmax(0,1fr)}
.new-client fieldset input,.new-client fieldset select{
  color:#1b2f50;font:inherit;font-size:14px;padding:8px 10px;
  width:100%;min-width:0;box-sizing:border-box;border-radius:7px;border:1px solid #bbcde6;background:#fff;
}
.new-client fieldset :is(input,select):focus-visible{outline:2px solid #6d9cfc;outline-offset:2px}
.new-client fieldset input::placeholder {color:#7586a1;font-size:13px}
.new-client .wide{grid-column:1/-1}
@container change (max-width:490px) {
  .new-client fieldset{grid-template-columns:minmax(0,1fr)}
  .new-client fieldset :is(input,select){font-size:16px}
}
</style>
