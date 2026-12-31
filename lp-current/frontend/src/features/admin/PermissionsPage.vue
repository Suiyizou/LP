<script setup>
import { computed, onBeforeUnmount, onMounted, ref } from "vue";
import { currentLocale } from "../../i18n";
import { onBeforeRouteLeave, onBeforeRouteUpdate, useRoute } from "vue-router";
import { User, OfficeBuilding, Promotion, Lock, InfoFilled } from "@element-plus/icons-vue";
import { fetchCustomerTransferAgents } from "../../services/businessCustomerApi.js";
import AdminOverseaAgentsPanel from "./AdminOverseaAgentsPanel.vue";
import AdminAccessLayout from "./AdminAccessLayout.vue";
import { roleKeys, accessCopy as c } from "./adminAccessCopy.js";
import { requestAdminAccess } from "./adminAccessApi.js";
import { roleScope } from "../../services/identityRouting.js";

defineOptions({ inheritAttrs: false });

import { permissionMessages as messages } from "../../i18n/adminAccessMessages.js";
const text = computed(()=>currentLocale.value === "en-US" ? messages.en : messages.zh);
const route = useRoute();
const roles = { admin: "ADMIN", employee: "BUSINESS", customer: "CUSTOMER", agent: "OVERSEA_AGENT" };
const icons = { ADMIN: Lock, BUSINESS: User, CUSTOMER: OfficeBuilding, OVERSEA_AGENT: Promotion };
const users = ref([]), selected = ref(""), draft = ref([]), role = ref("BUSINESS");
const busy = ref(""), note = ref(""), failure = ref(""), agentFailed = ref(false);
const controller = new AbortController();
const members = computed(() => users.value.filter(u => roles[u.role] === role.value));
const account = computed(() => members.value.find(u => u.subject === selected.value));
const locked = computed(() => !account.value || ["admin", "agent"].includes(account.value.role));
const dirty = computed(() => account.value && account.value.allowed.some(key =>
  draft.value.includes(key) !== account.value.permissions.includes(key)));
function canLeave() {
  return busy.value !== "write" && (!dirty.value || window.confirm(text.value.discard));
}
onBeforeRouteLeave(canLeave);
onBeforeRouteUpdate(to => {
  if (busy.value || !canLeave()) return false;
  choose(to.query.role, to.query.subject);
});
function normalize(user) {
  if (!user || !user.subject || !Array.isArray(user.allowed) || !Array.isArray(user.permissions) ||
    !Number.isSafeInteger(user.revision) || !["admin","employee","customer"].includes(user.role))
    throw Error(text.value.invalid);
  const allowed=roleScope(user.role).filter(key=>user.allowed.includes(key));
  if (user.role!=="admin" && user.permissions.some(key=>!allowed.includes(key))) throw Error(text.value.invalid);
  return {...user, allowed, assignedCustomers:Array.isArray(user.assignedCustomers)?user.assignedCustomers:[],
    permissions:allowed.filter(key=>user.permissions.includes(key))};
}
function clearStatus(){failure.value="";note.value="";}
function revert(){draft.value=[...(account.value?.permissions||[])];clearStatus();}
function choose(key, subject) {
  role.value = roleKeys.includes(key) ? key : "BUSINESS";
  selected.value = subject
    ? members.value.find(u => u.subject === subject)?.subject || ""
    : members.value[0]?.subject || "";
  revert();
}
function switchAccount(key, subject) {
  if (busy.value || !canLeave()) return;
  choose(key, subject);
}
function updateDraft(value){ if(!locked.value&&!busy.value){ draft.value=[...value]; clearStatus(); } }

async function refresh(conflict=false, initial=false) {
  if(busy.value || (!conflict && dirty.value && !window.confirm(text.value.discard))) return;
  busy.value="read";clearStatus();
  try {
    const [data, agents] = await Promise.all([
      requestAdminAccess({signal: controller.signal}), fetchCustomerTransferAgents().catch(() => null)
    ]);
    agentFailed.value = !Array.isArray(agents?.items);
    if(!Array.isArray(data?.users)) throw Error(text.value.invalid);
    const fresh=data.users.map(normalize);
    for (const agent of agents?.items || []) {
      fresh.push({ ...agent, subject: "internal:" + agent.id, role: "agent",
        allowed: [], permissions: [], assignedCustomers: [] });
    }
    if(new Set(fresh.map(u=>u.subject)).size!==fresh.length)throw Error(text.value.invalid);
    users.value=fresh;
    if (initial) {
      const fallback = fresh.some(u => u.role === "employee") ? "BUSINESS" : roles[fresh[0]?.role];
      choose(route.query.role || fallback, route.query.subject);
    } else choose(role.value, selected.value);
    if(conflict) failure.value=text.value.conflict;
  } catch(err) {
    if(conflict){users.value=[];selected.value="";draft.value=[];}
    failure.value=(err.status && err.message) || text.value.failed;
  } finally {busy.value="";}
}
async function save(){
  if(busy.value || locked.value || !dirty.value) return;
  const {subject,revision,allowed}=account.value;
  const permissions=allowed.filter(key=>draft.value.includes(key));
  if(!permissions.length&&!window.confirm(text.value.saveNone)) return;
  busy.value="write";clearStatus();
  try {
    const updated=normalize(await requestAdminAccess({
      update: {subject, permissions, revision}, signal: controller.signal
    }));
    if(updated.subject!==subject || updated.role!==account.value.role)throw Error(text.value.invalid);
    users.value=users.value.map(old=>old.subject===subject?updated:old);
    revert();note.value=text.value.saved;
  } catch(err) {
    if(err.status===409){busy.value="";await refresh(true);return;}
    failure.value=(err.status && err.message) || text.value.rejected;
  } finally {busy.value="";}
}
onMounted(()=>refresh(false, true));
onBeforeUnmount(()=>controller?.abort());
</script>

<template>
  <AdminAccessLayout :title="c.grants" :busy="!!busy" @refresh="refresh()">
    <p v-if="failure" role="alert" class="access-alert">{{ failure }}</p>
    <div class="grant-body" v-loading="busy === 'read'">
      <aside class="role-list">
        <h2>{{ c.roles }}</h2>
        <button v-for="key in roleKeys" :key="key" type="button" :aria-pressed="role === key"
          :disabled="!!busy" @click="key !== role && switchAccount(key)">
          <el-icon><component :is="icons[key]" /></el-icon>
          <span>{{ c[key] }}</span>
          <small :title="key === 'OVERSEA_AGENT' ? c.activeAgents : undefined">{{ key === 'OVERSEA_AGENT' && agentFailed ? '—' : users.filter(u => roles[u.role] === key).length }}</small>
        </button>
      </aside>
      <section class="grant-detail">
        <header>
          <h2>{{ c[role] }}</h2>
          <span class="status-label" :class="{processing: !locked}">{{ locked ? c.readOnly : c.byAccount }}</span>
          <span v-if="account && account.allowed.length" class="access-count">{{ text.granted }}
            <b>{{ draft.length }}</b> / {{ account.allowed.length }}
          </span>
        </header>
        <div v-if="members.length" class="grant-target">
          <label for="grant-account">{{ c.target }}</label>
          <el-select id="grant-account" :model-value="selected" filterable :disabled="!!busy"
            :placeholder="c.select" @change="switchAccount(role, $event)">
            <el-option v-for="u in members" :key="u.subject" :value="u.subject"
              :label="(u.displayName || u.username) + ' · ' + u.username" />
          </el-select>
          <span v-if="account?.status === 'DISABLED'" class="status-label failed">{{ text.disabled }}</span>
          <template v-if="!locked">
            <el-button link type="primary" :disabled="!!busy" @click="updateDraft(account.allowed)">{{ text.allOn }}</el-button>
            <el-button link type="primary" :disabled="!!busy" @click="updateDraft([])">{{ text.allOff }}</el-button>
          </template>
        </div>
        <div v-if="!account" class="grant-empty">{{ busy ? '' : agentFailed && role === 'OVERSEA_AGENT' ? c.failed : members.length ? c.select : c.noAccount }}</div>
        <template v-else>
          <AdminOverseaAgentsPanel v-if="account.role === 'agent' && busy !== 'read'" :agent="account" />
          <div v-else class="grant-grid">
            <table>
              <thead><tr><th>{{ c.module }}</th><th>{{ c.scope }}</th><th>{{ c.access }}</th></tr></thead>
              <tbody>
                <tr v-for="key in account.allowed" :key="key">
                  <td>{{ key === "business" && account.role === "customer" ? text.shipments : text.labels[key] }}</td>
                  <td>{{ key === "business" && account.role === "customer" ? text.assigned : text.hints[key] }}</td>
                  <td>
                    <el-switch :model-value="draft.includes(key)" :disabled="locked || !!busy"
                      :aria-label="text.labels[key]" @change="updateDraft($event ? [...draft,key] : draft.filter(k => k !== key))" />
                  </td>
                </tr>
              </tbody>
            </table>
            <p v-if="account.assignedCustomers.length">{{ text.company }} · {{ account.assignedCustomers.join("、") }}</p>
          </div>
          <p class="access-hint"><el-icon><InfoFilled /></el-icon>
            {{ account.role === 'agent' ? c.activeAgents + ' · ' + c.agentHint : locked ? text.fixed : text.note }}
            {{ account.status === 'DISABLED' && !locked ? text.inactive : '' }}
          </p>
          <footer v-if="!locked" class="grant-footer">
            <span role="status">{{ note || (dirty ? text.unchanged : !draft.length ? text.noRights : '') }}</span>
            <el-button :disabled="!dirty || !!busy" @click="revert">{{ text.reset }}</el-button>
            <el-button type="primary" :disabled="!dirty || !!busy" @click="save">{{ busy === "write" ? text.saving : text.save }}</el-button>
          </footer>
        </template>
      </section>
    </div>
  </AdminAccessLayout>
</template>
