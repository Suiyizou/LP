<template>
  <el-card class="packing-goal-controls" shadow="never">
    <strong>{{ label('title') }}</strong>
    <el-radio-group :model-value="goal.mode" @change="update('mode', $event)">
      <el-radio-button value="all-cargo">{{ label('all') }}</el-radio-button>
      <el-radio-button value="fixed-capacity">{{ label('fixed') }}</el-radio-button>
    </el-radio-group>
    <el-form label-position="top" class="packing-goal-fields">
      <el-form-item v-if="goal.mode === 'fixed-capacity'" :label="label('container')">
        <el-select :model-value="goal.containerId" @change="update('containerId', $event)">
          <el-option v-for="container in containers" :key="container.id" :value="container.id" :label="container.name" />
        </el-select>
      </el-form-item>
      <el-form-item v-if="goal.mode === 'fixed-capacity'" :label="label('objective')">
        <el-select :model-value="goal.optionalObjective" @change="update('optionalObjective', $event)">
          <el-option value="volume" :label="label('volume')" />
          <el-option value="quantity" :label="label('quantity')" />
        </el-select>
      </el-form-item>
      <el-form-item :label="label('mode')">
        <el-radio-group :model-value="searchMode" @change="emit('update:searchMode', $event)">
          <el-radio value="standard">{{ label('standard') }}</el-radio>
          <el-radio value="fast">{{ label('fast') }}</el-radio>
        </el-radio-group>
      </el-form-item>
    </el-form>
    <el-alert v-if="goal.mode === 'fixed-capacity'" :title="label('fixedHint')" type="info" :closable="false" />
    <p>{{ label('safe') }}</p>
  </el-card>
</template>
<script setup>
import { currentLocale } from '../i18n';
import { loadingGoalText } from '../i18n/loadingGoalText';
const props = defineProps({ goal: { type: Object, required: true }, containers: { type: Array, default: () => [] }, searchMode: { type: String, default: 'standard' } });
const emit = defineEmits(['update:goal', 'update:searchMode']);
const label = key => loadingGoalText(key, currentLocale.value);
const update = (key, value) => emit('update:goal', { ...props.goal, [key]: value, containerCount: 1 });
</script>
<style scoped>
.packing-goal-controls { margin-bottom: 16px; }
.packing-goal-controls :deep(.el-card__body) { display: flex; flex-direction: column; gap: 16px; }
.packing-goal-fields { display: grid; grid-template-columns: repeat(auto-fit, minmax(240px, 1fr)); gap: 16px; }
.packing-goal-fields :deep(.el-form-item) { margin-bottom: 0; }
.packing-goal-controls p { margin: 0; color: #64748b; font-size: 13px; line-height: 1.6; }
</style>
