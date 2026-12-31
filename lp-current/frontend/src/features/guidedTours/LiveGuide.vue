<script setup>
import { computed, nextTick, onBeforeUnmount, ref, watch } from "vue";
import { useRoute, useRouter } from "vue-router";
import { currentLocale } from "../../i18n";
import { canUse } from "../../services/identityCenter.js";
import { flows, followAction, targets, toursFor } from "./tourModel.js";
import { en, zh } from "./guideText.js";
import "./liveGuide.css";

const props = defineProps({ role: { type: String, required: true } });
const route = useRoute();
const router = useRouter();
const copy = computed(() => currentLocale.value.startsWith("en") ? en : zh);
const choices = computed(() => toursFor(props.role, canUse));
const menu = ref(false);
const flow = ref("");
const step = ref("");
const button = ref(null);
const panel = ref(null);
const box = ref(null);
const message = ref("");
const position = ref({});
const dropdown = ref(false);
const busy = ref(false);
const nav = ref("");
const info = computed(() => flows[flow.value]);
const index = computed(() => info.value?.steps.indexOf(step.value === "failure" ? "confirm" : step.value === "freshBatch" ? "recipient" : step.value) ?? -1);
const waiting = computed(() => ["freshBatch","recipient","uploadList","bindList","tickets","open","customer","confirm","failure","link","agent","transfer","run","viewRoute","expandTicket"].includes(step.value));
const canBack = computed(() => ["confirm","link","details","goal","run","find","matches","export","viewRoute","dates","boxes"].includes(step.value));
const final = computed(() => index.value === info.value?.steps.length - 1);
const words = computed(() => {
  const c = copy.value;
  if (nav.value) {
    const name = nav.value === "group" ? c.group[info.value.group]
      : flow.value === "agent" && props.role === "ADMIN" ? c.adminPeople
      : c[flow.value][route.path === info.value.via ? 2 : 1];
    return [nav.value === "sidebar" ? c.expand : c.nav + " · " + name, c.side];
  }
  return c[step.value === "agent" ? "agentStep" : step.value] || [];
});

// Only training identifiers go in the link. Never forward real shipment or account parameters.
const demo = computed(() => {
  const role = ({ OVERSEA_AGENT:1, CUSTOMER:2, ADMIN:3 })[props.role] || 0;
  const defaultTask = [0,5,6,7][role];
  const task = ({ importList:1, assign:0, agent:2, track:3, voyage:3, pack:4, mine:6, journey:6 })[flow.value] ?? defaultTask;
  const positions = {
    importList:[0,0,1,3], assign:[0,0,1,1,1,3], agent:[0,0,0,0,2],
    track:[0,0], voyage:[0,0,1,2,3], pack:[0,1,1,2], mine:[0,0,0,1], journey:[1,2,2,2]
  };
  const at = positions[flow.value]?.[index.value] ?? 0;
  const lang = currentLocale.value.startsWith("en") ? "en" : "zh";
  return "/guide/?lang="+lang+"&role="+role+"&task="+(role===1 ? 5 : task)+"&step="+(role===1 && flow.value ? Math.max(1,at) : at);
});
function returnToMenu() {
  stop();
  showMenu();
}
let observer, sizeObserver, frame, timer, previousTarget, previousStep, submitting = false;
function stop() {
  menu.value = false;
  flow.value = "";
  step.value = "";
  box.value = null;
  submitting = false;
  previousTarget = null;
  previousStep = "";
  dropdown.value = false;
  nav.value = message.value = "";
  clearTimeout(timer);
  cancelAnimationFrame(frame);
  frame = 0;
  observer?.disconnect();
  sizeObserver?.disconnect();
  window.removeEventListener("scroll", schedule, true);
  window.removeEventListener("resize", schedule);
  window.removeEventListener("keydown", escape, true);
  document.removeEventListener("pointerdown", outside, true);
}
function exit() {
  stop();
  if (!visible('[role="dialog"]')) button.value?.focus({preventScroll:true});
}
function escape(e) {
  if (e.key !== "Escape") return;
  if (menu.value || !visible('[role="dialog"],.el-select__popper')) exit();
}
function outside(e) {
  if (menu.value && !button.value?.contains(e.target) && !panel.value?.contains(e.target)) stop();
}
function showMenu() {
  if (menu.value || flow.value) return exit();
  menu.value = true;
  position.value = {};
  window.addEventListener("keydown", escape, true);
  document.addEventListener("pointerdown", outside, true);
  window.addEventListener("resize", schedule);
  window.addEventListener("scroll", schedule, true);
  nextTick(() => {
    layout();
    panel.value?.querySelector(".lp-walk__choice")?.focus({preventScroll:true});
  });
}
function begin(key) {
  if (!choices.value.includes(key)) return;
  menu.value = false;
  flow.value = key;
  step.value = flows[key].steps[0];
  observer = new MutationObserver(entries => {
    // A fast local API can close the dialog before the next animation frame.
    if (flow.value === "agent" && entries.some(e => e.attributeName === "data-guide-agent" &&
        e.target.dataset.guideAgent === "saving")) submitting = true;
    if (entries.some(e => !e.target.closest?.(".lp-walk,.lp-walk__frame"))) schedule();
  });
  observer.observe(document.body, { subtree:true, childList:true, attributes:true,
    attributeFilter:["class","inert","open","aria-expanded","disabled","data-guide-assignment","data-guide-agent","aria-hidden","style"] });
  sizeObserver = new ResizeObserver(schedule);
  schedule();
}
function visible(selector) {
  return [...document.querySelectorAll(selector)].find(node =>
    node.getClientRects().length && !node.closest('[inert],[aria-hidden="true"]') &&
    getComputedStyle(node).visibility !== "hidden");
}
function schedule() {
  if (!frame && (menu.value || flow.value)) frame = requestAnimationFrame(() => { frame = 0; layout(); });
}
function navigate() {
  // Navigation is the only programmatic action. Never click a control on the user's behalf.
  if (nav.value && info.value && !message.value) void router.push(info.value.path + (flow.value === "journey" ? "?tab=tracking" : ""));
}
function change(delta) {
  if (busy.value) return;
  if (delta > 0 && final.value) return exit();
  step.value = info.value.steps[index.value + delta];
  schedule();
}
function activeTargets() {
  const key = flow.value, spec = info.value, c = copy.value;
  const results = key === "pack" && route.path === "/planner/results";
  const detail = key === "voyage" && route.path === "/workspace/tracking/query" && !!route.query.shipmentId;
  const tab = route.query.tab === "tracking";
  const inPage = results || detail || (route.path.replace(/\/$/, "") === spec.path &&
    (key !== "mine" || !tab) && (key !== "journey" || tab));
  nav.value = "";
  busy.value = false;
  if (!inPage) {
    const link = key === "journey" ? ".customer-tracking-nav" : key === "mine" ? ".customer-surface-workspace nav button:first-of-type" :
      route.path === spec.via ? 'a.stm-button[href="' + spec.path + '"]' :
      '.workspace-navigation__link[href="' + (spec.via || spec.path) + '"]';
    const item = visible(link);
    const group = spec.group && visible('[data-group="' + spec.group + '"] .workspace-navigation__trigger');
    nav.value = item ? "item" : group ? "group" : "sidebar";
    return [item || group || visible(".persistent-workspace__mobile,.workspace-fold")];
  }
  // The toolbar uses display:contents. Only its children have client rects.
  const assignment = document.querySelector(".shipment-list-page [data-guide-assignment]")?.dataset.guideAssignment;
  const agent = visible("[data-guide-agent]")?.dataset.guideAgent;
  const selected = visible(targets.open);
  busy.value = (key === "assign" && assignment === "saving") || (key === "agent" && agent === "saving");
  const listState = key === "importList" ? {
    targetChosen: visible(".task-destination-select.has-target, .task-code-strip"),
    readyToBind: visible(targets.bindList),
    boundResult: visible(targets.batchResult),
    previousBatch: visible(".task-results") || (!visible(targets.recipient) && !visible(".task-code-strip") && visible(".task-draft"))
  } : {};
  step.value = followAction(key, step.value, { ...listState, assignment, agent, submitting, selected,
    inDetail: key === "journey" ? visible(".customer-tracking-list .journey[open]") : !!route.query.shipmentId,
    receipt: visible(targets.receipt), results });
  submitting = busy.value;
  const dialog = visible('[role="dialog"]');
  if (dialog && !((key === "assign" && assignment && assignment !== "closed") || (key === "agent" && agent))) {
    message.value = c.hidden;
    return [];
  }
  let selector = targets[step.value];
  if (step.value === "filter" && !visible(selector)) selector = ".shipment-list-table .el-table__header-wrapper";
  const target = visible(selector);
  if (target && busy.value) message.value = c.busy;
  else if (target?.matches(":disabled,.is-disabled") && step.value !== "export")
    message.value = step.value === "run" ? c.noCargo : c.disabled;
  if (!target && ["tickets","link","details","viewRoute","expandTicket","ports"].includes(step.value) &&
    visible(".el-table__empty-block, .workspace-empty-state, .el-empty, .ocean-workspace .el-alert") && !visible(".el-loading-mask"))
    message.value = c.empty;
  if (!target) return [];
  if (step.value === "recipient") return [target, visible(targets.uploadList)].filter(Boolean);
  if (!["tickets","link","details","review"].includes(step.value)) return [target];
  // Outline the entire action column, not an arbitrarily chosen shipment or customer.
  const viewport = target.closest(".el-table__body-wrapper")?.getBoundingClientRect();
  if (!viewport) return [target];
  const column = [...document.querySelectorAll(selector)].filter(node => {
    const r = node.getBoundingClientRect();
    return r.height && r.top >= viewport.top - 1 && r.bottom <= viewport.bottom + 1;
  });
  return column.length ? column : [target];
}
function layout() {
  if (!panel.value || (!flow.value && !menu.value)) return;
  const w = window.innerWidth, h = window.innerHeight;
  if (menu.value) {
    const anchor = button.value.getBoundingClientRect();
    const right = Math.max(10, Math.min(w-anchor.right, w-panel.value.offsetWidth-10));
    const top = Math.max(8, Math.min(anchor.bottom+7,h-panel.value.offsetHeight-10));
    position.value = { right:right+"px", top:top+"px" };
    return;
  }
  message.value = "";
  const elements = activeTargets();
  const first = elements[0];
  dropdown.value = !!visible(".el-select__popper, .el-popper[role=listbox]");
  if (!first && !message.value) message.value = copy.value.locate;
  if (first !== previousTarget || step.value !== previousStep) {
    sizeObserver.disconnect();
    sizeObserver.observe(panel.value);
    if (first) {
      sizeObserver.observe(first);
      first.scrollIntoView({block:"nearest",inline:"nearest",behavior:"instant"});
    }
    previousTarget = first;
    previousStep = step.value;
    clearTimeout(timer);
    timer = setTimeout(schedule, 320); // Vue transition and lazy table layout
    nextTick(schedule);
  }
  let rect = null;
  if (first) {
    const bounds = elements.map(node => node.getBoundingClientRect());
    const left = Math.max(4, Math.min(...bounds.map(r => r.left))-5);
    const right = Math.min(w-4, Math.max(...bounds.map(r => r.right))+5);
    const top = Math.max(4, bounds[0].top-5), bottom = Math.min(h-4, bounds.at(-1).bottom+5);
    if (right > left && bottom > top) rect = {left,top,right,bottom};
  }
  box.value = rect && {left:rect.left+"px",top:rect.top+"px",width:(rect.right-rect.left)+"px",height:(rect.bottom-rect.top)+"px"};
  const width = panel.value.offsetWidth, height = panel.value.offsetHeight;
  let x = w-width-16, y = h-height-16;
  if (rect) {
    x = (rect.left+rect.right-width)/2;
    y = (rect.top+rect.bottom-height)/2;
    // Element Plus puts role=dialog on the full-screen overlay. Measure the inner form.
    const modal = first.closest('.el-dialog,[role="dialog"]')?.getBoundingClientRect();
    if (modal && modal.right + width + 24 < w) x = modal.right+14;
    else if (modal && modal.left > width+24) x = modal.left-width-14;
    else if (modal && modal.top > height+24) y = modal.top-height-14;
    else if (modal && modal.bottom + height+24 < h) y = modal.bottom+14;
    else if (!nav.value && ["tickets","link","details","filter","search","review"].includes(step.value) && rect.bottom + height + 26 < h) y = rect.bottom+16;
    else if (rect.right + width + 26 < w) x = rect.right+16;
    else if (rect.left > width+26) x = rect.left-width-16;
    else if (rect.bottom+height+24 < h) y = rect.bottom+14;
    else if (rect.top > height+24) y = rect.top-height-14;
    else y = rect.top+rect.bottom<h ? h-height-10 : 10;
  }
  position.value = { left:Math.round(Math.max(10, Math.min(x, w-width-10)))+"px",
    top:Math.round(Math.max(10, Math.min(y, h-height-10)))+"px" };
}
watch(() => route.path, (path, before) => {
  if (menu.value) return stop();
  if (!info.value) return;
  if (["track","voyage"].includes(flow.value) && (path === flows.voyage.path ||
      (path === "/workspace/tracking/query" && route.query.shipmentId))) {
    flow.value = "voyage";
    schedule();
    return;
  }
  if (path !== info.value.path && path !== info.value.via && !(flow.value === "pack" && path === "/planner/results")) return stop();
  if (before === "/planner/results") step.value = "cargo";
  schedule();
});
watch(() => props.role, stop);
onBeforeUnmount(stop);
</script>

<template>
  <button v-if="choices.length" ref="button" type="button" class="lp-walk-trigger" :title="copy.launch"
    :aria-label="copy.launch" :aria-expanded="!!(flow || menu)" @click="showMenu">
    <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.7" aria-hidden="true">
      <circle cx="12" cy="12" r="9.25"/><path d="m16.5 7.5-3 6-6 3 3-6z" stroke-linejoin="round"/>
    </svg><span>{{ copy.launch }}</span>
  </button>
  <Teleport to="body">
    <div v-if="flow && box && !dropdown" :key="nav || step" class="lp-walk__frame" :style="box" aria-hidden="true"></div>
    <section v-if="menu || flow" ref="panel" data-i18n-ignore class="lp-walk" :class="{'lp-walk--hide':dropdown}"
      :style="position" :aria-label="copy.launch" :data-step="menu ? 'menu' : nav || step">
      <header>
        <strong>{{ menu ? copy.title : copy[flow][0] }}</strong>
        <button type="button" class="lp-walk__close" :aria-label="copy.exit" @click="exit">×</button>
      </header>
      <template v-if="menu">
        <a class="lp-walk__demo" :href="demo" target="_blank" rel="noopener noreferrer">
          <b>▷ {{ copy.demo }}</b> <small>{{ copy.preview }}</small>
        </a>
        <button v-for="item in choices" :key="item" type="button" class="lp-walk__choice" :data-task="item" @click="begin(item)">
          {{ copy[item][0] }} <span>{{ flows[item].steps.length }} {{ copy.count }} →</span>
        </button>
        <small>{{ copy.live }}</small>
      </template>
      <template v-else>
        <div class="lp-walk__progress" aria-hidden="true"><i v-for="i in info.steps.length" :key="i" :class="{on:!nav && i<=index+1}"></i></div>
        <div aria-live="polite" :key="nav || step" class="lp-walk__instruction">
          <h3><span v-if="!nav">{{ index+1 }}/{{ info.steps.length }}</span>{{ words[0] }}</h3>
          <p>{{ words[1] }}</p>
          <p v-if="message" class="lp-walk__note">{{ message }}</p>
        </div>
        <div class="lp-walk__links">
          <a :href="demo" target="_blank" rel="noopener noreferrer">▷ {{ copy.demo }}</a>
          <button type="button" v-if="!busy" @click="returnToMenu">{{ copy.menu }}</button>
        </div>
        <footer>
          <button type="button" class="lp-walk__quit" @click="exit">{{ copy.exit }}</button>
          <button v-if="canBack && !nav && !busy" type="button" @click="change(-1)">{{ copy.previous }}</button>
          <button v-if="nav" type="button" class="lp-walk__next" @click="navigate">{{ copy.go }} →</button>
          <button v-else-if="!waiting && (box || final)" type="button" class="lp-walk__next" @click="change(1)">
            {{ final ? copy.done : copy.next }}
          </button>
          <button v-else-if="!box && !busy" type="button" @click="previousTarget=null;layout()">{{ copy.check }}</button>
          <span v-else>{{ busy ? '…' : copy.waiting }}</span>
        </footer>
      </template>
    </section>
  </Teleport>
</template>
