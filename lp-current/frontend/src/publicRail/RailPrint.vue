<script setup>
import { railText as railLabel } from '../i18n/publicRailMessages.js'
import { currentLocale } from '../i18n'
const railText = key => railLabel(key, currentLocale.value)
import { computed } from 'vue'
import { accessMessage } from '../i18n/loadingAccessText.js'

const props = defineProps({
  access: { type: Object, required: true },
  boxName: String, origin: String, total: String, metrics: Array, checks: Array,
  fmtLimit: Function
})
const steps = computed(() => props.access.steps.map(s => ({ ...s, u: props.access.units[s.index] })))
const order = computed(() => new Map(steps.value.map(s => [s.index, s.order])))
const fmt = n => n.toLocaleString('en-US', { maximumFractionDigits: 4 })
const requirements = u => [u.noRotate ? railText('fixedOrientation') : railText('upright'), u.nonStack ? railText('doNotStack') : ''].filter(Boolean).join(' · ')
const right = computed(() => props.access.doorEnd === 'max')
const headings = computed(() => ({ lateral: railText('lateralCenterOfGravityOffset'), half:railText('frontToRearWeightDifference'), bogie:railText('estimatedBogieLoadDifference') }))
const verify = computed(() => ([railText('nameplateAndVehicle'), railText('balanceAndLoad'), railText('securingAndDoorProtection')]))
const reminders = computed(() => {
  const conditions = { referenceDoor:railText('actualDoorOpening'), equipment:railText('forkliftSpecifications'), approach:railText('doorApproach'), unknownDoor:railText('clearOpening') }
  const missing = [], details = []
  for (const issue of props.access.issues) {
    if (conditions[issue.code]) missing.push(conditions[issue.code])
    else {
      const at = [issue.index, issue.otherIndex].filter(i => order.value.has(i)).map(i => railText('step') + order.value.get(i) + railText('stepSuffix'))
      const msg = accessMessage({ ...issue, index: undefined, otherIndex: undefined }, currentLocale.value)
      details.push([...at, msg].join(' · '))
    }
  }
  if (missing.length) details.unshift(railText('verify') + missing.join('、') + '。')
  return details
})
// A step's index points to the physical unit. Its order is the actual sequence.
// Keep elevations separate so an upper load never hides the unit beneath it.
const floors = computed(() => {
  const heights = new Map()
  for (const s of steps.value) {
    const z = s.u.z
    if (!heights.has(z)) heights.set(z, [])
    heights.get(z).push(s)
  }
  return Array.from(heights, ([z, items]) => ({z,items})).sort((a,b) => a.z - b.z)
})
const paired = computed(() => floors.value.length > 1 && props.access.lengthCm / props.access.widthCm < 4)
const canvas = computed(() => paired.value ? 346 : 720)
const scale = computed(() => Math.min((canvas.value - 24) / props.access.lengthCm, (floors.value.length > 1 ? 142 : 263) / props.access.widthCm))
const W = computed(() => props.access.lengthCm * scale.value)
const H = computed(() => props.access.widthCm * scale.value)
const size = u => Math.min(29, u.w * scale.value * .56, u.l * scale.value / (String(steps.value.length).length * .72 + .5))
const dense = computed(() => steps.value.some(s => size(s.u) < 10))
const namesFit = s => size(s.u) >= 19 && s.u.w * scale.value >= 58 && (s.u.name.length + 1) * 12 < s.u.l * scale.value
const groups = computed(() => {
  const batches = []
  for (const s of steps.value) {
    const u = s.u
    const key = JSON.stringify([u.cargoNo, u.name, u.l, u.w, u.h, u.weightKg, requirements(u)])
    const last = batches.at(-1)
    if (last && last.key === key) last.end = s.order
    else batches.push({ key, u, start:s.order, end:s.order })
  }
  return batches
})
</script>
<template>
  <div class="slip">
    <header>
      <div><h1>{{ railText('railLoadingPreCheck') }}</h1><span class="origin">{{ origin }}</span></div>
      <strong>{{ boxName }}　{{ steps.length }} {{ railText('unitSuffix') }}　{{ total }} kg</strong>
    </header>
    <section class="balance">
      <div v-for="m in metrics" :key="m.key">
        {{ headings[m.key] }} <span v-if="Number(fmtLimit(m)) > 0">· {{ m.direction }}</span>
        <b>{{ fmtLimit(m) }} {{ m.unit }} <small>{{ railText('limit') }} {{ fmt(m.max) }} {{ m.unit }}</small></b>
      </div>
    </section>
    <section class="sequence">
      <div class="heading"><h2>{{ railText('loadingSequence') }}</h2><strong :class="{wait: access.status==='review'}">{{ access.status === 'review' ? railText('reviewOrder') : railText('straightEntryCheckPassed') }}</strong></div>
      <p v-if="reminders.length" class="warning">{{ reminders.join(' ') }}</p>
      <p class="key"><template v-if="steps.length > 1">{{ railText('loadInOrderFrom1') }} {{ steps.length }}。</template>{{ floors.length>1 ? railText('useOneSequenceAcrossAll') : '' }}</p>
    </section>
    <div :class="{paired}">
    <figure v-for="floor in floors" :key="floor.z">
      <figcaption v-if="floors.length>1">{{ railText('baseHeight') }} {{ fmt(floor.z) }} cm</figcaption>
      <svg :viewBox="'0 0 ' + canvas + ' ' + (H + 44)" role="img" :aria-label="railText('topViewOfLoadingSequence')">
        <g :transform="'translate('+(canvas-W)/2+' 35)'">
          <text y="-12" font-size="14">{{ right ? railText('nose') : railText('doors') }}</text>
          <text :x="W" y="-12" text-anchor="end" font-size="15">{{ right ? railText('doors') : railText('nose') }}</text>
          <text :x="W/2" y="-12" text-anchor="middle" font-size="13" fill="#a24614">{{ right ? railText('loadThroughTheRightDoor') : railText('loadThroughTheLeftDoor') }}</text>
          <rect :width="W" :height="H" fill="#f9fbfd" stroke="#203d58" stroke-width="2"/>
          <g v-for="s in floor.items" :key="s.order" :transform="'translate('+s.u.x*scale+' '+s.u.y*scale+')'">
            <rect :width="s.u.l*scale" :height="s.u.w*scale" :fill="s.u.color" fill-opacity=".12" stroke="#526e8b" stroke-width="1.1" />
            <g v-if="size(s.u)>=10" :transform="'translate('+s.u.l*scale/2+' '+s.u.w*scale/2+')'" text-anchor="middle">
              <text v-if="steps.length > 1 && s.u.l*scale>=57 && s.u.w*scale>=100 && (s.order===1 || s.order===steps.length)" y="-34" font-size="12" fill="#97450f">{{ s.order===1?railText('first'):railText('last') }}</text>
              <text :font-size="size(s.u)" :y="size(s.u)*.34 - (namesFit(s)?9:0)">{{ s.order }}</text>
              <text v-if="namesFit(s)" font-size="12" y="18" font-weight="400">{{ s.u.name }}</text>
            </g>
          </g>
          <line :x1="right?W:0" :x2="right?W:0" :y2="H" stroke="#ba5016" stroke-width="6" stroke-dasharray="11 4"/>
        </g>
      </svg>
    </figure>
    </div>
    <table class="batches">
      <thead><tr><th>{{ railText('loadingSteps') }}</th><th>{{ railText('cargo') }}</th><th>{{ railText('quantity') }}</th><th>{{ railText('unitWeightKg') }}</th><th>{{ railText('lWHCm') }}</th><th>{{ railText('requirements') }}</th></tr></thead>
      <tbody><tr v-for="b in groups" :key="b.start">
        <td><strong>{{ b.start }}<template v-if="b.end!==b.start"> – {{ b.end }}</template></strong></td>
        <td>{{ b.u.name }}</td><td>{{ b.end-b.start+1 }}</td><td>{{ fmt(b.u.weightKg) }}</td>
        <td>{{ [b.u.l,b.u.w,b.u.h].map(fmt).join(' × ') }}</td><td>{{ requirements(b.u) }}</td>
      </tr></tbody>
    </table>
    <table v-if="floors.length>1 || dense" class="positions">
      <thead><tr><th>{{ railText('label116') }}</th><th>{{ railText('fromDoorCm') }}</th><th>{{ railText('fromLeftWallCm') }}</th><th>{{ railText('baseCm') }}</th><th>{{ railText('supportingSteps') }}</th></tr></thead>
      <tbody><tr v-for="s in steps" :key="s.order">
        <td>{{ s.order }}</td><td>{{ fmt(s.distanceCm) }}</td><td>{{ fmt(s.u.y) }}</td><td>{{ fmt(s.u.z) }}</td>
        <td>{{ s.supportIndices.map(i => order.get(i)).join(' / ') || '—' }}</td>
      </tr></tbody>
    </table>
    <footer>
      <div><strong>{{ railText('preDispatchChecks') }}</strong><span v-for="(v,i) in verify" :key="i">{{ checks.includes(i)?'☑':'☐' }} {{ v }}</span></div>
      <p>{{ railText('singleContainerPreCheckOnly') }}</p>
    </footer>
  </div>
</template>
<style scoped>
.slip {color:#193653; font:13px/1.5 "Microsoft YaHei",sans-serif; print-color-adjust:exact; -webkit-print-color-adjust:exact; font-variant-numeric:tabular-nums;}
.slip header,.heading,.balance,footer div {display:flex;align-items:center;justify-content:space-between;gap:12px}
.slip header{padding-bottom:12px;border-bottom:2px solid #22476a}
.slip header strong{font-size:17px}
.slip h1{display:inline;font-size:23px;letter-spacing:.5px}
.slip h2{font-size:18px;margin:0}
.slip p{margin:4px 0}
.origin{margin-left:12px;color:#415874;font-size:12px}
.balance{padding:13px 0;border-bottom:1px solid #adbdce;color:#415774;font-size:12px}
.balance div{flex:1;padding-left:12px;border-left:1px solid #c6d3e1}
.balance div:first-child{padding-left:0;border:0}
.balance b{display:block;font-size:17px;color:#173754;margin-top:3px}
.balance small{font-size:11px;font-weight:400}
.sequence{margin-top:17px;break-after:avoid}
.heading strong{font-size:14px;color:#174c83}
.wait,.warning{color:#953d0a!important}
.slip .warning{padding:6px 10px;background:#fff5ea;border-left:3px solid #cd6514;margin:8px 0}
.key{font-size:12px;color:#425871}
.paired{display:flex;flex-wrap:wrap;justify-content:space-between}
.paired figure{width:48.5%}
figure{margin:3px 0 7px;break-inside:avoid}
figcaption{font-weight:700}
svg{width:100%;display:block;fill:#133350;font-weight:700}
.slip table{border-collapse:collapse;width:100%;font:inherit;font-size:12px;margin:6px 0 9px}
.slip table thead{display:table-header-group}
.slip table tr, footer {break-inside:avoid}
.slip table td,.slip table th{padding:5px 6px;text-align:left;overflow-wrap:anywhere;border-bottom:1px solid #c8d4dc}
.slip table th{background:#eaf0f7;font-size:11px;white-space:nowrap;color:#1a3c60;border-top:1px solid #afc3d5}
.slip .positions td{padding:2px 6px;font-size:11px}
footer{margin-top:12px;color:#324b61}
footer div{justify-content:flex-start;gap:22px}
.slip footer p{margin-top:7px;font-size:11px}
</style>
