<script setup>
import { railText as railLabel } from '../i18n/publicRailMessages.js'
import { currentLocale } from '../i18n'
const railText = key => railLabel(key, currentLocale.value)
import { computed, nextTick, onBeforeUnmount, ref, shallowRef } from 'vue'
import { Close, Document, Picture, Tickets, UploadFilled } from '@element-plus/icons-vue'
import { cargoConstraintFlags } from '../utils/cargoConstraints.js'
import { MAX_ROWS, MAX_PIECES } from './manifest.js'
import { prepareTable, recognize } from './importClient.js'

defineProps({ source: String })
const emit = defineEmits(['accept'])
const modes = computed(() => [
  { key: 'excel', title: railText('spreadsheet'), icon: Tickets },
  { key: 'image', title: railText('image'), icon: Picture },
  { key: 'text', title: railText('text'), icon: Document }
])
const fields = computed(() => [
  ['lengthCm', railText('lengthCm')], ['widthCm', railText('widthCm')], ['heightCm', railText('heightCm')],
  ['quantity', railText('quantity')], ['weightKg', railText('unitWeightKg')]
])
const tags = computed(() => [['nonStack', railText('doNotStack')], ['noRotate', railText('fixedOrientation')]])
const modal = ref(), picker = ref(), draft = ref()
const mode = ref('excel'), text = ref(''), file = shallowRef(null), imageUrl = ref('')
const phase = ref('source'), busy = ref(false), dragging = ref(false), usedAI = ref(false)
const rows = ref([]), errors = ref([]), warnings = ref([])
let controller
const isImage = computed(() => mode.value === 'image')
const isText = computed(() => mode.value === 'text')
const ready = computed(() => !busy.value && (isText.value
  ? text.value.trim().length > 0 && text.value.length <= 12000 : !!file.value))
const transfer = computed(() => isImage.value ? railText('theSelectedImage') : isText.value ? railText('theCurrentText') : railText('textExtractedFromTheSpreadsheet'))
function releaseFile() {
  file.value = null
  if (imageUrl.value) URL.revokeObjectURL(imageUrl.value)
  imageUrl.value = ''
}
function reset() {
  controller?.abort()
  controller = null
  busy.value = false
  dragging.value = false
  phase.value = 'source'
  rows.value = []
  errors.value = []
  warnings.value = []
  filtered.value = null
  text.value = ''
  releaseFile()
}
onBeforeUnmount(reset)
function open(files) {
  reset()
  mode.value = 'excel'
  modal.value.showModal()
  if (files?.length) load(files)
}
defineExpose({ open })
function choose(key) {
  if (busy.value || key === mode.value) return
  mode.value = key
  errors.value = []
  releaseFile()
  if (key === 'text') nextTick(() => draft.value?.focus())
}
function load(files) {
  dragging.value = false
  if (phase.value !== 'source' || busy.value || !files?.length) return
  releaseFile()
  errors.value = []
  const f = files[0]
  if (files.length !== 1) errors.value.push(railText('chooseOneListAtA'))
  else if (f.size === 0 || f.size > 5242880) errors.value.push(railText('selectANonEmptyFile'))
  else if (/\.(?:xlsx?|csv|tsv)$/i.test(f.name)) mode.value = 'excel'
  else if (/\.(?:png|jpe?g|webp)$/i.test(f.name) || /^image\/(?:png|jpeg|webp)$/i.test(f.type)) mode.value = 'image'
  else errors.value.push(railText('chooseExcelCsvTsvPng'))
  if (errors.value.length) return
  file.value = f
  if (isImage.value) imageUrl.value = URL.createObjectURL(f)
  else run(false)
}
function paste(event) {
  const files = event.clipboardData?.files
  if (files?.length && phase.value === 'source') {
    event.preventDefault()
    load(files)
  }
}
function clearErrors() {
  errors.value = []
}
function handleFile(event) {
  load(event.target.files)
  event.target.value = ''
}
function numeric(value, key) {
  const raw = String(value ?? '').trim()
  if (!/^(?:\d+\.?\d*|\.\d+)$/.test(raw)) return false
  const n = Number(raw)
  return Number.isFinite(n) && n > 0 && (key !== 'quantity' || Number.isSafeInteger(n))
}
function cleanRow(raw) {
  const r = raw || {}
  const flags = cargoConstraintFlags(r)
  return {
    name: String(r.name ?? '').trim(), model: String(r.model ?? '').trim(),
    type: r.type === 'pallet' ? 'pallet' : 'normal',
    nonStack: flags.nonStack, noRotate: flags.noRotate,
    ...Object.fromEntries(fields.value.map(([key]) => [key, String(r[key] ?? '')]))
  }
}
const totals = computed(() => {
  let pieces = 0, kg = 0
  for (const r of rows.value) {
    if (!r.name.trim() || fields.value.some(([key]) => !numeric(r[key], key))) return null
    const q = Number(r.quantity)
    pieces += q
    kg += q * Number(r.weightKg)
    if (!Number.isFinite(kg) || !Number.isFinite(q * r.lengthCm * r.widthCm * r.heightCm)) return null
  }
  return { pieces, kg: kg.toLocaleString('en-US', { maximumFractionDigits: 5 }) }
})
const invalid = computed(() => {
  if (!rows.value.length) return railText('keepAtLeastOneRow')
  if (!totals.value) return railText('enterANamePositiveDimensions')
  if (totals.value.pieces > MAX_PIECES) return railText('maximumNumberOfUnitsIs') + MAX_PIECES + railText('splitTheList')
  return ''
})
const filtered = shallowRef(null)
async function requestAI() {
  if (!ready.value) return
  errors.value = []
  warnings.value = []
  filtered.value = null
  if (mode.value === 'excel') {
    const request = new AbortController()
    controller = request
    usedAI.value = false
    busy.value = true
    try {
      const table = await prepareTable(file.value, request.signal)
      if (request.signal.aborted) return
      filtered.value = table
    } catch (e) {
      if (!request.signal.aborted) errors.value = [e.message || railText('checkTheSpreadsheetFormat')]
      return
    } finally {
      if (controller === request) {
        controller = null
        busy.value = false
      }
    }
  }
  phase.value = 'consent'
}
async function run(ai) {
  if (!ready.value || (ai && phase.value !== 'consent')) return
  const request = new AbortController()
  controller = request
  busy.value = true
  errors.value = []
  warnings.value = []
  usedAI.value = ai
  phase.value = 'source'
  try {
    const result = await recognize({mode: mode.value, file: file.value, text: isText.value ? text.value : '', ai, signal: request.signal})
    if (request.signal.aborted) return
    if (result.errors?.length) errors.value = result.errors
    else if (!result.rows?.length) errors.value = [railText('noCargoDetectedCheckThe')]
    else if (result.rows.length > MAX_ROWS) errors.value = [railText('importAtMost') + MAX_ROWS + railText('rowsSplitTheList')]
    else {
      rows.value = result.rows.map(cleanRow)
      warnings.value = result.warnings || []
      phase.value = 'review'
    }
  } catch (e) {
    if (!request.signal.aborted) errors.value = [e.message || railText('recognitionFailedTryAgainLater')]
  } finally {
    if (controller === request) {
      controller = null
      busy.value = false
    }
  }
}
function accept() {
  if (busy.value || phase.value !== 'review' || invalid.value || errors.value.length) return
  emit('accept', rows.value.map(r => ({
    ...r, name: r.name.trim(), keepUpright: true,
    ...Object.fromEntries(fields.value.map(([key]) => [key, Number(r[key])]))
  })))
  modal.value.close()
}
</script>
<template>
  <dialog ref="modal" class="smart-import" :class="{ reviewing: phase === 'review' }"
    aria-labelledby="import-title" @close="reset" @paste="paste" @dragover.prevent @drop.prevent="load($event.dataTransfer.files)">
    <header class="import-bar">
      <h2 id="import-title">{{ phase === 'review' ? railText('reviewResults') : railText('smartImport') }}</h2>
      <button type="button" class="close-import" :aria-label="railText('closeImport')" @click="modal.close()"><el-icon><Close /></el-icon></button>
    </header>
    <section v-if="phase === 'consent'" class="import-body">
      <h3>{{ railText('useAiRecognition') }}</h3>
      <p class="consent-note">{{ transfer }}{{ railText('willBeSentToLp') }}</p>
      <p v-if="isText">{{ text.length }} {{ railText('characters') }}</p>
      <p v-else>{{ file?.name }}</p>
      <div v-if="filtered?.warnings?.length" class="file-warnings" role="status">
        <div v-for="msg in filtered.warnings" :key="msg">{{ msg }}</div>
      </div>
      <details v-if="!isImage" :open="!!filtered" class="ai-preview">
        <summary>{{ railText('reviewContentBeforeSending') }}</summary>
        <pre>{{ filtered?.text ?? text }}</pre>
      </details>
      <img v-else class="consent-image" :src="imageUrl" :alt="railText('imageToAnalyze')" />
    </section>
    <section v-else-if="phase === 'source'" class="import-body">
      <div class="source-tabs" role="group" :aria-label="railText('source')">
        <button v-for="item in modes" :key="item.key" type="button" :disabled="busy"
          :aria-pressed="mode === item.key" @click="choose(item.key)">
          <el-icon><component :is="item.icon" /></el-icon>{{ item.title }}
        </button>
      </div>
      <template v-if="isText">
        <textarea ref="draft" v-model="text" :aria-label="railText('cargoDetails')" :disabled="busy"
          :placeholder="railText('pasteOneItemPerLine')" @input="clearErrors"></textarea>
        <p :class="{ oversized: text.length > 12000 }">{{ text.length }} {{ railText('textLimit') }}{{ text.length > 12000 ? railText('label42') : '' }}</p>
      </template>
      <template v-else>
        <input ref="picker" type="file" hidden :disabled="busy" :accept="isImage ? 'image/png,image/jpeg,image/webp' : '.xlsx,.xls,.csv,.tsv'" :aria-label="railText('selectACargoList')" @change="handleFile" />
        <button type="button" class="source-picker" :class="{dragging}" :disabled="busy" @click="picker.click()"
          @dragover.prevent="dragging=true" @dragleave.self="dragging=false">
          <img v-if="imageUrl" :src="imageUrl" :alt="railText('imagePreview')" />
          <el-icon v-else size="34"><UploadFilled /></el-icon>
          <span>
            <strong>{{ file?.name || (isImage ? railText('chooseDropOrPasteA') : railText('selectOrDropASpreadsheet')) }}</strong>
            <small>{{ isImage ? 'PNG / JPG / WebP' : 'XLSX / XLS / CSV / TSV' }} {{ railText('upTo5Mb') }}</small>
          </span>
          <span class="pick-label">{{ file ? railText('replaceFile') : railText('browse') }}</span>
        </button>
      </template>
      <p v-if="busy" role="status">{{ usedAI ? railText('readingTheListWithAi') : railText('readingLocally') }}</p>
      <p v-else>{{ isImage ? railText('imagesAreSentForAi') : railText('spreadsheetsAndTextAreProcessed') }}</p>
      <div v-if="errors.length" class="file-issues" role="alert">
        <div v-for="(err,i) in errors" :key="i">{{ err }}</div>
      </div>
    </section>
    <section v-else class="import-body smart-review">
      <div class="review-meta">
        <span>{{ usedAI ? railText('aiRecognition') : railText('readLocally') }} · {{ isText ? railText('label56') : file?.name }}</span>
        <strong v-if="totals">{{ rows.length }} {{ railText('types') }}　{{ totals.pieces }} {{ railText('unitSuffix') }}　{{ totals.kg }} kg</strong>
      </div>
      <p>{{ railText('verifyDimensionsQuantitiesAndUnit') }}</p>
      <div v-if="warnings.length" class="file-warnings" role="status">
        <div v-for="(warning,i) in warnings" :key="i">{{ warning }}</div>
      </div>
      <div class="file-scroll">
        <table>
          <thead>
            <tr>
              <th>{{ railText('cargoName') }}</th>
              <th v-for="[key,label] in fields" :key="key">{{ label }}</th>
              <th v-for="[key,label] in tags" :key="key">{{ label }}</th>
              <th>{{ railText('actions') }}</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="(r,i) in rows" :key="i">
              <td class="review-name">
                <label><span>{{ railText('cargoName') }}</span>
                  <input name="name" v-model="r.name" :aria-label="railText('cargoRow') + (i+1)" :aria-invalid="!r.name.trim()" :placeholder="railText('required')" />
                </label>
                <small v-if="r.model">{{ r.model }}</small>
              </td>
              <td v-for="[key,label] in fields" :key="key">
                <label><span>{{ label }}</span>
                  <input :name="key" v-model="r[key]" :inputmode="key==='quantity' ? 'numeric' : 'decimal'"
                    :aria-label="label+' '+(i+1)" :aria-invalid="!numeric(r[key],key)" :placeholder="railText('required')" />
                </label>
              </td>
              <td v-for="[key,label] in tags" :key="key" class="tag">
                <label><span>{{ label }}</span>
                  <input :name="key" type="checkbox" v-model="r[key]" :aria-label="label+' '+(i+1)" />
                </label>
              </td>
              <td class="delete-row"><button type="button" :aria-label="railText('deleteRow')+(i+1)+railText('rowSuffix')" @click="rows.splice(i,1)">{{ railText('delete') }}</button></td>
            </tr>
          </tbody>
        </table>
      </div>
      <p v-if="invalid" role="alert" class="file-issues">{{ invalid }}</p>
    </section>
    <footer class="import-footer">
      <div v-if="phase === 'review'" class="review-effect">{{ railText('onConfirmationReplace') }}{{ source === 'demo' ? railText('theSampleData') : railText('theCurrentList') }}{{ railText('andKeepTheContainerType') }}</div>
      <div class="file-actions">
        <template v-if="phase === 'consent'">
          <el-button @click="phase = 'source'">{{ railText('back') }}</el-button>
          <el-button type="primary" @click="run(true)">{{ railText('confirmAndAnalyze') }}</el-button>
        </template>
        <template v-else-if="phase === 'review'">
          <el-button @click="phase = 'source'">{{ railText('back') }}</el-button>
          <el-button type="primary" :disabled="!!invalid || !!errors.length" @click="accept">{{ railText('confirmImport') }}</el-button>
        </template>
        <template v-else>
          <el-button @click="modal.close()">{{ railText('cancel') }}</el-button>
          <el-button :disabled="!ready" :type="isImage ? 'primary' : 'default'" @click="requestAI">{{ railText('aiRecognition') }}</el-button>
          <el-button v-if="!isImage" type="primary" :disabled="!ready" @click="run(false)">{{ railText('readLocally') }}</el-button>
        </template>
      </div>
    </footer>
  </dialog>
</template>
