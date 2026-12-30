<template>
  <div v-if="loading" class="packing-run-controls">
    <el-alert v-if="elapsedSeconds >= 300" :title="label('longTitle')" :description="label('longHint')" type="warning" :closable="false" show-icon />
    <p>{{ label('elapsed', { minutes: Math.floor(elapsedSeconds / 60), seconds: elapsedSeconds % 60 }) }} · {{ stageText }}</p>
    <p>{{ etaText }}</p>
    <small v-if="activityAgeSeconds >= 30">{{ label('activity', { seconds: activityAgeSeconds }) }}</small>
    <div class="packing-run-buttons">
      <el-button v-if="elapsedSeconds >= 300 && !acknowledged" @click="acknowledged = true">{{ label('continue') }}</el-button>
      <el-button :disabled="searchMode === 'fast'" @click="emit('fast')">{{ label('switchFast') }}</el-button>
      <el-button type="primary" :disabled="!hasFeasible" @click="emit('use-current')">{{ label('useCurrent') }}</el-button>
      <el-button @click="emit('cancel')">{{ label('stop') }}</el-button>
    </div>
    <small v-if="!hasFeasible">{{ label('currentMissing') }}</small>
  </div>
</template>
<script setup>
import { computed, ref, watch } from 'vue';
import { currentLocale } from '../i18n';
import { loadingGoalText } from '../i18n/loadingGoalText';
const props = defineProps({ loading: Boolean, elapsedSeconds: Number, activityAgeSeconds: Number, phase: String, eta: Object, hasFeasible: Boolean, searchMode: String });
const emit = defineEmits(['fast', 'use-current', 'cancel']);
const acknowledged = ref(false);
watch(() => props.elapsedSeconds, value => { if (value < 300) acknowledged.value = false; });
const label = (key, params) => loadingGoalText(key, currentLocale.value, params);
const stageText = computed(() => label(({ 'fixed-required': 'phaseRequired', 'fixed-optional': 'phaseOptional', 'fixed-candidate': 'phaseCandidate' })[props.phase] || 'phaseSearch'));
const etaText = computed(() => props.eta ? label('eta', { min: Math.max(1, Math.ceil(props.eta.minSeconds / 60)), max: Math.max(1, Math.ceil(props.eta.maxSeconds / 60)) }) : label('etaUnknown'));
</script>
<style scoped>
.packing-run-controls {
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto;
  align-items: center;
  gap: 3px 14px;
  padding: 12px 16px;
  border: 1px solid #cfdef6;
  border-radius: 12px;
  background: linear-gradient(110deg, #eaf2ff, #f7fbff 75%);
}
.packing-run-controls p {
  grid-column: 1;
  margin: 0;
  font-size: 13px;
  line-height: 1.6;
  color: #38567c;
}
.packing-run-controls p:first-of-type {
  color: #204a93;
  font-weight: 600;
}
.packing-run-controls p:first-of-type::before {
  content: "";
  display: inline-block;
  margin: 0 9px 1px 2px;
  width: 8px;
  height: 8px;
  border-radius: 50%;
  background: #3a6ccc;
  box-shadow: 0 0 0 3px #d6e4ff;
}
.packing-run-controls small, .packing-run-controls :deep(.el-alert) {
  grid-column: 1 / -1;
  line-height: 1.5;
  color: #506787;
}
.packing-run-buttons {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  grid-column: 2;
  grid-row: 1 / 3;
}
.packing-run-controls:has(.el-alert) .packing-run-buttons { grid-row: 2 / 4; }
.packing-run-buttons :deep(.el-button) { margin-left: 0; }
@media (max-width: 1170px) {
  .packing-run-controls { display: flex; flex-direction: column; align-items: stretch; }
  .packing-run-buttons { margin-block: 5px; }
}
@media (max-width: 600px) {
  .packing-run-controls { padding: 11px 12px; }
  .packing-run-buttons :deep(.el-button) { flex: 1 0 auto; }
}
</style>
