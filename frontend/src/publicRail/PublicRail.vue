<script setup>
import { ref, shallowRef, computed, onBeforeUnmount, nextTick } from 'vue'
import { Upload, Download, Link, DocumentChecked } from '@element-plus/icons-vue'
import RailPackingPage from '../components/RailPackingPage.vue'
import { MAX_ROWS, MAX_PIECES, downloadTemplate } from './manifest.js'
import './public.css'

const limits = { rows: MAX_ROWS, pieces: MAX_PIECES }
const picker = ref(null), preview = ref(null)
const staged = shallowRef([]), errors = ref([]), reading = ref(false), dragging = ref(false)
const downloadBusy = ref(false), fileName = ref(''), copied = ref('')
let worker, timeout, reset
const totals = computed(() => staged.value.reduce((acc, r) =>
  ({ pieces: acc.pieces + r.quantity, kg: acc.kg + r.quantity*r.weightKg }), { pieces: 0, kg: 0 }))
function stop() {
  clearTimeout(timeout)
  worker?.terminate()
  worker = null
  reading.value = false
}
onBeforeUnmount(() => { stop(); clearTimeout(reset) })
function discard() {
  staged.value = []
  fileName.value = ''
}
function problem(message) {
  stop()
  discard()
  errors.value = [message]
}
async function readFiles(files) {
  dragging.value = false
  if (reading.value || !files?.length || preview.value.open) return
  if (files.length !== 1) return problem('每次请选择一份清单。')
  const file = files[0]
  if (file.size > 5*1024*1024) return problem('文件超过 5 MB，请拆分清单。')
  reading.value = true
  fileName.value = file.name
  errors.value = []
  try {
    const current = new Worker(new URL('./parseWorker.js', import.meta.url), { type: 'module' })
    worker = current
    current.onmessage = async ({ data }) => {
      if (worker !== current) return
      stop()
      if (data.errors?.length) {
        discard()
        errors.value = data.errors
        return
      }
      staged.value = data.rows
      await nextTick()
      preview.value?.showModal()
    }
    current.onerror = () => { if (worker === current) problem('未能打开清单，请检查格式或重新下载模板。') }
    timeout = setTimeout(() => problem('文件读取超时，请拆分或另存为较小的清单。'), 18000)
    current.postMessage(file)
  } catch { problem('无法读取文件，请使用新版浏览器重试。') }
}
function importFile(e) {
  readFiles(e.target.files)
  e.target.value = ''
}
function accept(apply) {
  if (!staged.value.length) return
  apply(staged.value)
  preview.value.close()
  nextTick(() => document.querySelector('.rail-manifest')?.scrollIntoView({block:'nearest'}))
}
async function template() {
  downloadBusy.value = true
  try { await downloadTemplate() }
  catch { errors.value = ['下载失败，请刷新后重试。'] }
  finally { downloadBusy.value = false }
}
async function share() {
  clearTimeout(reset)
  try {
    await navigator.clipboard.writeText(location.origin + import.meta.env.BASE_URL)
    copied.value = '链接已复制'
  } catch { copied.value = '请复制地址栏链接' }
  reset = setTimeout(() => { copied.value = '' }, 2600)
}
</script>
<template>
  <RailPackingPage :public-limits="limits">
    <template #manifest="{ apply, source }">
      <section class="file-strip" aria-label="导入货物" :class="{ dragging }"
        @dragover.prevent="dragging = true" @dragleave.self="dragging = false" @drop.prevent="readFiles($event.dataTransfer.files)">
        <div class="file-intro">
          <el-icon size="26" aria-hidden="true"><DocumentChecked /></el-icon>
          <div><strong>导入货物清单</strong>
            <p>文件仅在本机处理，刷新后清空。分享链接不含清单。</p>
          </div>
        </div>
        <div class="file-actions">
          <input ref="picker" type="file" hidden accept=".xlsx,.xls,.csv,.tsv" aria-label="选择货物清单" @change="importFile" />
          <el-button type="primary" :loading="reading" :icon="Upload" @click="picker.click()">{{ reading ? '读取中' : '导入 Excel' }}</el-button>
          <el-button :icon="Download" :loading="downloadBusy" @click="template">下载模板</el-button>
          <el-button :icon="Link" @click="share">{{ copied || '复制链接' }}</el-button>
        </div>
      </section>
      <div v-if="errors.length" class="file-issues" role="alert">
        <strong>清单未导入，原数据已保留</strong>
        <div v-for="(err,i) in errors" :key="i">{{ err }}</div>
        <button type="button" @click="errors = []">关闭</button>
      </div>
      <dialog ref="preview" class="file-preview" aria-labelledby="preview-heading" @close="discard">
        <header>
          <h2 id="preview-heading">确认导入货物</h2>
          <p>{{ fileName }}</p>
          <strong>{{ staged.length }} 类　{{ totals.pieces }} 件　{{ totals.kg.toLocaleString('en-US', { maximumFractionDigits: 5 }) }} kg</strong>
        </header>
        <div class="file-scroll">
          <table>
            <thead><tr><th>货物名称</th><th>长 × 宽 × 高 (cm)</th><th>件数</th><th>单重 (kg)</th><th>装载要求</th></tr></thead>
            <tbody><tr v-for="(r,i) in staged" :key="i">
              <td>{{ r.name }}<small v-if="r.model"> {{ r.model }}</small></td>
              <td>{{ r.lengthCm }} × {{ r.widthCm }} × {{ r.heightCm }}</td>
              <td>{{ r.quantity }}</td><td>{{ r.weightKg }}</td>
              <td>{{ r.noRotate ? '固定朝向' : '保持直立' }}{{ r.nonStack ? ' · 禁压' : '' }}</td>
            </tr></tbody>
          </table>
        </div>
        <footer>
          <p>确认后替换{{ source === 'demo' ? '示例数据' : '当前清单' }}，保留箱型。请核实实箱参数后点击「自动配载」。</p>
          <div class="file-actions">
            <el-button @click="preview.close()">取消</el-button>
            <el-button type="primary" @click="accept(apply)">确认导入</el-button>
          </div>
        </footer>
      </dialog>
    </template>
  </RailPackingPage>
</template>

