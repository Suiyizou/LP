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
.packing-run-controls { margin: 16px 0; padding: 18px; border: 1px solid #d5e3ef; border-radius: 10px; background: #f7fafc; }
.packing-run-buttons { display: flex; flex-wrap: wrap; gap: 10px; margin: 12px 0; }
.packing-run-buttons :deep(.el-button) { margin-left: 0; }
.packing-run-controls p { color: #164b6d; margin: 12px 0 6px; }
.packing-run-controls small { color: #64748b; }
</style>
