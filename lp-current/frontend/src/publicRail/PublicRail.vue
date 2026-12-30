<script setup>
import { railText as railLabel } from '../i18n/publicRailMessages.js'
import { currentLocale } from '../i18n'
const railText = key => railLabel(key, currentLocale.value)
import { ref, onBeforeUnmount, nextTick } from 'vue'
import { Upload, Download, Link, DocumentChecked } from '@element-plus/icons-vue'
import RailPackingPage from '../components/RailPackingPage.vue'
import SmartImport from './SmartImport.vue'
import { MAX_ROWS, MAX_PIECES, downloadTemplate } from './manifest.js'
import './public.css'

const limits = { rows: MAX_ROWS, pieces: MAX_PIECES }
const importer = ref(null), dragging = ref(false)
const downloadBusy = ref(false), templateError = ref(''), copied = ref('')
let reset
onBeforeUnmount(() => clearTimeout(reset))
function drop(event) {
  dragging.value = false
  importer.value.open(event.dataTransfer.files)
}
function accept(rows, apply) {
  apply(rows)
  nextTick(() => document.querySelector('.rail-manifest')?.scrollIntoView({ block: 'nearest' }))
}
async function template() {
  templateError.value = ''
  downloadBusy.value = true
  try { await downloadTemplate() }
  catch { templateError.value = railText('couldNotDownloadTheTemplate') }
  finally { downloadBusy.value = false }
}
async function share() {
  clearTimeout(reset)
  try {
    await navigator.clipboard.writeText(location.origin + import.meta.env.BASE_URL)
    copied.value = railText('linkCopied')
  } catch { copied.value = railText('copyTheLinkFromThe') }
  reset = setTimeout(() => { copied.value = '' }, 2600)
}
</script>

<template>
  <RailPackingPage :public-limits="limits">
    <template #manifest="{ apply, source }">
      <section class="file-strip" :aria-label="railText('importCargo')" :class="{ dragging }"
        @dragover.prevent="dragging = true" @dragleave.self="dragging = false" @drop.prevent="drop">
        <div class="file-intro">
          <el-icon size="26" aria-hidden="true"><DocumentChecked /></el-icon>
          <div>
            <strong>{{ railText('importCargoList') }}</strong>
            <p>{{ railText('spreadsheetsImagesAndTextSupported') }}</p>
          </div>
        </div>
        <div class="file-actions">
          <el-button type="primary" :icon="Upload" @click="importer.open()">{{ railText('smartImport') }}</el-button>
          <el-button :icon="Download" :loading="downloadBusy" @click="template">{{ railText('downloadTemplate') }}</el-button>
          <el-button :icon="Link" @click="share">{{ copied || railText('copyLink') }}</el-button>
        </div>
      </section>
      <p v-if="templateError" role="alert">{{ templateError }}</p>
      <SmartImport ref="importer" :source="source" @accept="accept($event, apply)" />
    </template>
  </RailPackingPage>
</template>
