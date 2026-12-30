<script setup>
import { computed, markRaw, onMounted, onScopeDispose, ref, watch } from "vue";
import { useI18n } from "vue-i18n";
import { Box, Download, Plus, Upload, Close, DocumentCopy, RefreshLeft } from "@element-plus/icons-vue";
import { canUse, identityView } from "../../services/identityCenter.js";
import { packingCopy } from "../../i18n/copilotPacking.js";
import { accessMessage } from "../../i18n/loadingAccessText.js";
import {
  boxIds, packingStart, makeRow, sampleRows, packingPlan, packingSummary, packingBox, readPackingRows, railSheet
} from "./copilotPacking.js";

const props = defineProps({ job: { type: Object, required: true }, disabled: Boolean });
const emit = defineEmits(["align"]);
const { locale } = useI18n();
const t = computed(() => packingCopy(locale.value));
const mode = props.job.mode;
const rail = mode === "rail";
const owner = identityView();
let gone = false, worker = null;
function live() {
  const now = identityView();
  return !gone && !!now && !!owner && now.version === owner.version && now.subject === owner.subject
    && now.role === owner.role && props.job.mode === mode && (mode === "sea" || rail)
    && canUse("business") && canUse(rail ? "rail" : "packing");
}

const allowed = ref(live());
const fresh = !props.job.packing;
if (fresh) props.job.packing = packingStart(mode, props.job.command, t.value);
const state = props.job.packing;
const box = computed(() => packingBox(mode, state.id));
const summary = computed(() => state.result);
const layer = ref(0), busy = ref(""), error = ref(""), editor = ref(false), file = ref(null);
const blocked = computed(() => !!busy.value || props.disabled || !allowed.value);
const dims = ["lengthCm", "widthCm", "heightCm", "weightKg", "quantity"];
const labels = computed(() => [t.value.length, t.value.width, t.value.height, t.value.mass, t.value.count]);
const units = computed(() => summary.value?.units.filter(u => u.z === summary.value.floors[layer.value]) || []);
const fmt = n => Number(n).toLocaleString(locale.value, { maximumFractionDigits: 2 });
const prior = ref(null);

function stop() {
  worker?.terminate();
  worker = null;
  busy.value = "";
}
function check() {
  if (live()) return true;
  stop();
  allowed.value = false;
  return false;
}
function invalidate() {
  state.result = null;
  layer.value = 0;
  error.value = "";
}
watch([() => state.id, () => state.gapCm, () => state.spanMm, () => state.rows], invalidate, { deep:true, flush:"sync" });
onScopeDispose(() => { gone = true; stop(); });
onMounted(() => {
  if (!check()) return;
  if (fresh && state.text) { editor.value = true; load(state.text); }
});
function change() {
  state.source = "own";
  prior.value = null;
}
function replace(rows, source) {
  if (!check()) return;
  prior.value = state.rows.length ? { rows: state.rows, source: state.source } : null;
  state.rows = rows;
  state.source = source;
  state.text = "";
  editor.value = false;
  emit("align");
}
function undo() {
  if (!check() || !prior.value) return;
  Object.assign(state, prior.value);
  prior.value = null;
}
async function load(input) {
  if (!check() || blocked.value || !input) return;
  busy.value = "read";
  invalidate();
  try {
    const rows = await readPackingRows(input, t.value);
    if (check()) replace(rows, typeof input === "string" ? "fromText" : "file");
  } catch (e) {
    if (check()) error.value = e.message || t.value.importError;
  } finally { busy.value = ""; emit("align"); }
}
function picked(event) {
  const input = event.target.files?.[0];
  event.target.value = "";
  if (input) load(input);
}
function calculate() {
  if (!check() || blocked.value) return;
  invalidate();
  const plan = packingPlan(state);
  if (plan.error) {
    error.value = (plan.line ? t.value.rowError.replace("{n}", plan.line) + " " : "") + t.value[plan.error];
    return;
  }
  busy.value = "solve";
  const fail = () => { stop(); error.value = t.value.failed; };
  try {
    // Use the same solver as both workbenches with a private worker per active card.
    // The shared packing client cancels the previous job and must not interrupt another plan.
    const mine = new Worker(new URL("../../workers/packingWorker.js", import.meta.url), { type: "module" });
    worker = mine;
    mine.onerror = mine.onmessageerror = () => { if (mine === worker) fail(); };
    mine.onmessage = ({ data }) => {
      if (worker !== mine || !check() || data.type === "partial" || data.type === "progress") return;
      const result = data.result?.evaluations?.[0];
      if (!result) return fail();
      stop();
      try { state.result = markRaw(packingSummary(plan, result)); }
      catch { fail(); }
      emit("align");
    };
    mine.postMessage({ id: 1, payload: JSON.parse(JSON.stringify(plan.payload)) });
  } catch { fail(); }
}

async function download() {
  const report = summary.value;
  if (!check() || blocked.value || !report?.ok) return;
  busy.value = "export";
  error.value = "";
  try {
    const { plan, evaluation } = report;
    let data;
    if (rail) {
      const { utils, write } = await import("xlsx");
      const book = utils.book_new();
      const sheet = utils.aoa_to_sheet(railSheet(report, t.value));
      sheet["!cols"] = [24, 32, 14, 37, 24, 13, 13].map(wch => ({ wch }));
      sheet["!merges"] = [
        { s: { r:6, c:0 }, e: { r:6, c:2 } },
        { s: { r:6, c:3 }, e: { r:6, c:6 } },
        ...[7, 8].map(r => ({ s: { r, c:0 }, e: { r, c:6 } }))
      ];
      utils.book_append_sheet(book, sheet, t.value.trial);
      data = new Blob([write(book, { type:"array", bookType:"xlsx" })],
        { type:"application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" });
    } else {
      const { createPackingReportPdf } = await import("../../services/exportReport.js");
      data = await createPackingReportPdf({
        format:"pdf", container:plan.box, evaluation, boxIndex:1,
        placements:evaluation.packedBoxes[0].placed, cargos:plan.payload.cargos,
        accessSettings:plan.payload.accessSettings, globalGapCm:plan.payload.globalGapCm,
        utilizationPercent:100, showMassBalance:true, locale:t.value.id
      });
    }
    if (!check() || report !== summary.value) return;
    const a = document.createElement("a");
    const url = URL.createObjectURL(data);
    a.href = url;
    a.download = "LP-" + mode + "-" + state.id.toUpperCase() + (rail ? ".xlsx" : ".pdf");
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 30000);
  } catch { error.value = t.value.exportFailed; }
  finally { busy.value = ""; }
}
</script>

<template>
  <section class="packing-card">
    <p v-if="!allowed" role="alert">{{ t.missing }}</p>
    <template v-else>
      <header>
        <strong><el-icon><Box /></el-icon>{{ rail ? t.railTitle : t.seaTitle }}<small>{{ t.one }}</small></strong>
        <span class="source">{{ t[state.source] }}</span>
      </header>
      <fieldset :disabled="blocked">
        <div class="settings">
          <label>{{ t.type }}
            <select v-model="state.id">
              <option disabled value="">—</option>
              <option v-for="id in boxIds[mode]" :key="id" :value="id">{{ id.toUpperCase() }}</option>
            </select>
          </label>
          <label>{{ t.gap }} · cm<input type="number" min="0.1" step="0.1" v-model.number="state.gapCm" /></label>
          <label v-if="rail">{{ t.span }} · mm<input type="number" min="1" v-model.number="state.spanMm" /></label>
          <p v-if="box">{{ t.boxInfo }} {{ [box.lengthCm,box.widthCm,box.heightCm].join(' × ') }} cm<br>{{ t.limit }} {{ fmt(box.payloadKg) }} kg</p>
          <p v-else>{{ t.boxError }}</p>
        </div>
        <div class="actions">
          <input hidden ref="file" type="file" accept=".xlsx,.xls,.csv,.tsv,.txt" @change="picked" />
          <button type="button" :title="t.replace" @click="file.click()"><el-icon><Upload /></el-icon>{{ t.pick }}</button>
          <button type="button" @click="editor=!editor"><el-icon><DocumentCopy /></el-icon>{{ t.paste }}</button>
          <button type="button" @click="replace(sampleRows(t.sampleName),'sample')">{{ t.useSample }}</button>
          <button type="button" v-if="prior" @click="undo"><el-icon><RefreshLeft /></el-icon>{{ t.undo }}</button>
        </div>
        <div v-if="editor" class="paste">
          <textarea v-model="state.text" :aria-label="t.paste" :placeholder="t.prompt" rows="3" />
          <div class="actions">
            <button type="button" class="primary" :disabled="!state.text.trim()" @click="load(state.text)">{{ t.apply }}</button>
            <button type="button" @click="editor=false">{{ t.close }}</button>
            <small>{{ t.replace }}</small>
          </div>
        </div>
        <div class="items" @input="change">
          <div class="line titles" aria-hidden="true">
            <span>{{ t.name }}</span><span v-for="label in labels" :key="label">{{ label }}</span>
            <span>{{ t.top }}</span><span>{{ t.lock }}</span>
          </div>
          <div v-for="(row,i) in state.rows" :key="i" class="line">
            <label class="cargo"><i :style="{backgroundColor:row.color}" />
              <input v-model="row.name" :placeholder="t.blankName" :aria-label="t.name+' '+(i+1)" />
            </label>
            <label v-for="(k,j) in dims" :key="k"><span>{{ labels[j] }}</span>
              <input v-model.number="row[k]" type="number" :min="k==='quantity'?1:0" :step="k==='quantity'?1:'any'"
                :aria-label="labels[j]+' '+(i+1)" />
            </label>
            <label class="flag"><input type="checkbox" v-model="row.nonStack" :aria-label="t.top+' '+(i+1)" /><span>{{ t.top }}</span></label>
            <label class="flag"><input type="checkbox" v-model="row.noRotate" :aria-label="t.lock+' '+(i+1)" /><span>{{ t.lock }}</span></label>
            <button type="button" :aria-label="t.remove+' '+(i+1)" @click="state.rows.splice(i,1);change()"><el-icon><Close /></el-icon></button>
          </div>
        </div>
        <div class="actions">
          <button type="button" @click="state.rows.push(makeRow({},state.rows.length));change()"><el-icon><Plus /></el-icon>{{ t.add }}</button>
          <small>{{ t.note }}</small>
        </div>
      </fieldset>
      <div class="actions end">
        <button v-if="busy==='solve'" type="button" @click="stop">{{ t.stop }}</button>
        <button type="button" class="primary" :disabled="blocked || !state.id || editor || !state.rows.length" @click="calculate">
          {{ busy==='solve' ? t.busy : busy ? t.working : t.go }}
        </button>
      </div>
      <p v-if="error" class="problem" role="alert">{{ error }}</p>

      <div v-if="summary && !editor" class="results" aria-live="polite">
        <div class="row">
          <strong :class="{ bad: !summary.ok }">{{ summary.ok ? t.check : t.blocked }}</strong>
          <button v-if="summary.ok" type="button" :disabled="blocked" @click="download">
            <el-icon><Download /></el-icon>{{ rail?t.exportRail:t.exportSea }}
          </button>
        </div>
        <p v-if="summary.error" class="bad">{{ t[summary.error] || t.failed }}</p>
        <p v-for="issue in summary.issues.filter(i=>i.severity==='blocked' && i.code!=='baseBlocked')" :key="issue.code" class="bad">
          {{ accessMessage(issue,t.id) }}
        </p>
        <div class="metrics">
          <div>{{ t.used }}<b>{{ summary.units.length }} / {{ summary.plan.quantity }}</b></div>
          <div>{{ t.total }}<b>{{ fmt(summary.loaded) }} kg</b></div>
          <div>{{ t.space }}<b>{{ fmt(summary.used) }}%</b></div>
          <div v-for="[key,value,limit,unit,ok] in summary.metrics" :key="key" :class="{bad:!ok}">
            {{ t[key] }} {{ key==='bogie'?t.est:'' }}
            <b>{{ fmt(Math.abs(value)) }} {{ unit }}</b>
            ≤ {{ fmt(limit) }} {{ unit }}
          </div>
        </div>
        <template v-if="summary.units.length">
          <div class="row">
            <b>{{ t.map }}</b>
            <label v-if="summary.floors.length>1">{{ t.layer }}
              <select v-model="layer" :aria-label="t.layer">
                <option v-for="(z,i) in summary.floors" :value="i" :key="i">{{ fmt(z) }} cm</option>
              </select>
            </label>
          </div>
          <div class="plan">
            <div class="row"><span>{{ t.head }}</span><b>← {{ t.end }}</b></div>
            <svg :viewBox="'-3 -3 '+(box.lengthCm+6)+' '+(box.widthCm+6)" role="img" :aria-label="t.map">
              <rect :width="box.lengthCm" :height="box.widthCm" fill="#f6f9fd" stroke="#637b9d" stroke-width="2" />
              <line x1="0" :y1="box.widthCm/2" :x2="box.lengthCm" :y2="box.widthCm/2" stroke="#8ba1bb" stroke-dasharray="6 6" />
              <g v-for="u in units" :key="u.index">
                <title>{{ u.order || '–' }} · {{ u.name }} · {{ fmt(u.weightKg) }} kg</title>
                <rect :x="u.x" :y="u.y" :width="u.l" :height="u.w" :fill="u.color" stroke="#fff" stroke-width="1.4" rx="1.5" />
                <text v-if="u.order" :x="u.x+u.l/2" :y="u.y+u.w/2" dominant-baseline="middle" text-anchor="middle"
                  :font-size="Math.min(u.l/(String(u.order).length+1),u.w*.6,box.lengthCm/36)" fill="#fff" font-weight="650">{{ u.order }}</text>
              </g>
              <line :x1="box.lengthCm" :x2="box.lengthCm" y1="0" :y2="box.widthCm" stroke="#e67924" stroke-width="5" stroke-dasharray="10 6"/>
            </svg>
            <small>{{ summary.ok ? t.orderHint : t.unavailable }}</small>
          </div>
          <details v-if="summary.ok">
            <summary>{{ t.order }} · {{ summary.units.length }}</summary>
            <ol><li v-for="u in summary.units.slice().sort((a,b)=>a.order-b.order)" :key="u.index">
              {{ u.name }} · {{ fmt(u.weightKg) }} kg · {{ [u.l,u.w,u.h].map(fmt).join(' × ') }} cm
            </li></ol>
          </details>
        </template>
        <small>{{ t.notice }}</small>
      </div>
    </template>
  </section>
</template>

<style scoped>
.packing-card{container-type:inline-size;width:100%;max-width:820px;min-width:0;background:#fff;color:#1a314f;font-size:13px;line-height:1.5;border:1px solid #dbe4ee;border-radius:12px;padding:16px;text-align:left;box-sizing:border-box}
.packing-card *{box-sizing:border-box}
header,.row,.actions,strong,button,.flag,.cargo{display:flex;align-items:center;gap:8px}
header,.row{justify-content:space-between;flex-wrap:wrap}
header{margin-bottom:14px}
header strong{font-size:16px}
strong .el-icon{color:#2563c6;font-size:18px}
small,.source,.settings p{color:#607691;font-size:12px;font-weight:400;line-height:1.5}
.source{background:#edf4ff;color:#1e57a6;padding:3px 8px;border-radius:5px}
fieldset{padding:0;margin:0;border:0;min-width:0}
.settings{display:flex;flex-wrap:wrap;align-items:center;gap:8px;padding:10px;background:#f4f7fb;border-radius:7px;font-size:12px}
.settings label{color:#4a647f;flex:1 1 90px;min-width:0}
.settings input,.settings select{margin-top:3px}
.settings p{flex:2 1 180px;margin:0;text-align:right}
input:not([type=checkbox]),select,textarea{width:100%;min-width:0;font:inherit;color:#173557;background:white;border:1px solid #d4deed;border-radius:5px;padding:5px 6px;font-variant-numeric:tabular-nums}
input[type=number]{appearance:textfield}
input[type=number]::-webkit-inner-spin-button,input[type=number]::-webkit-outer-spin-button{appearance:none;margin:0}
input[type=checkbox]{width:15px;height:15px;accent-color:#205fc3;margin:0}
button{font:inherit;font-weight:550;background:white;border:1px solid #d2e0ef;color:#25518e;border-radius:6px;padding:6px 10px;cursor:pointer}
button:hover:enabled{background:#eaf2ff}
button.primary{padding:7px 18px;color:white;background:#165dc0;border-color:#165dc0}
button.primary:hover:enabled{background:#114b9a}
button:disabled{opacity:.6;cursor:default}
.actions{flex-wrap:wrap;margin:12px 0 0}
.actions small{flex:1 1 235px}
.end{justify-content:flex-end}
.paste{margin-top:10px}
textarea{resize:vertical}
.items{margin-top:12px;max-height:270px;overflow:auto}
.line{display:grid;grid-template-columns: minmax(92px,2.5fr) repeat(3,minmax(40px,1fr)) minmax(65px,1.2fr) minmax(38px,.85fr) 45px 40px 28px;gap:6px;align-items:center;padding:5px 1px}
.titles{background:#fff;position:sticky;top:0;z-index:1;color:#56708d;font-size:12px}
.line label{min-width:0}
.line label span{display:none}
.line button{border:none;padding:6px}
.flag{justify-content:center}
.cargo i{height:18px;width:4px;flex:none;border-radius:2px}
.results{display:grid;gap:11px;border-top:1px solid #e1e7f1;margin-top:12px;padding-top:12px}
.results strong{color:#165dc0}
.metrics{display:grid;grid-template-columns:repeat(3,1fr);gap:1px;background:#dfe8f2;border:1px solid #dfe8f2;border-radius:6px;overflow:hidden;font-size:12px;color:#536884}
.metrics div{background:#f8fafd;padding:9px;overflow-wrap:anywhere}
.metrics b{display:block;font-size:15px;color:#18365c;font-variant-numeric:tabular-nums}
.problem,.results .bad,.bad b{color:#ac4516}
.problem{padding:8px;background:#fff4ea}
.results p{margin:0}
.row select{width:auto}
.plan{padding:10px 12px;background:#f5f8fc;border-radius:7px;color:#607691;font-size:12px}
.plan b{color:#b75812}
.plan svg{width:100%;display:block;max-height:218px;margin:4px auto}
summary{cursor:pointer;color:#205cae}
ol{max-height:150px;overflow:auto;padding-left:30px}
@container(max-width:575px){
  .titles{display:none}
  .line:not(.titles){grid-template-columns:repeat(5,minmax(0,1fr));gap:7px 4px;border-top:1px solid #e4ebf3;padding:8px 1px}
  .line label span{display:block;color:#526986;font-size:11px}
  .cargo{grid-column:1/5}
  .line button{grid-column:5;grid-row:1;justify-self:end}
  .flag{grid-column:span 2;justify-content:flex-start}
  .settings p{flex-basis:100%;text-align:left}
  .metrics div{padding:6px}
  .metrics b{font-size:13px}
  .actions button{padding:6px}
  .actions.end button.primary{flex:1;justify-content:center}
}
</style>
