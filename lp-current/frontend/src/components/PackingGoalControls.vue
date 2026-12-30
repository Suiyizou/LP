<template>
  <el-card class="packing-goal-controls" :class="{ 'is-fixed': goal.mode === 'fixed-capacity' }" shadow="never">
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
      <el-form-item v-if="goal.mode === 'fixed-capacity'" :label="label('count')">
        <el-input-number :model-value="goal.containerCount" :min="1" :max="24" :precision="0" :step="1"
          controls-position="right" @change="update('containerCount', $event || 1)" />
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
    <p>{{ label(goal.mode !== 'fixed-capacity' && preference === 'smart' ? 'smart' : 'safe') }}</p>
  </el-card>
</template>
<script setup>
import { currentLocale } from '../i18n';
import { loadingGoalText } from '../i18n/loadingGoalText';
const props = defineProps({ preference: String, goal: { type: Object, required: true }, containers: { type: Array, default: () => [] }, searchMode: { type: String, default: 'standard' } });
const emit = defineEmits(['update:goal', 'update:searchMode']);
const label = key => loadingGoalText(key, currentLocale.value);
const update = (key, value) => emit('update:goal', { ...props.goal, [key]: value });
</script>
<style scoped>
.packing-goal-controls {
  --el-card-border-radius: 0;
  border-color: var(--planner-line);
  margin: 0;
  container-type: inline-size;
}
.packing-goal-controls :deep(.el-card__body) {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 8px 14px;
  padding: 13px 18px;
}
.packing-goal-controls strong {
  font-size: 14px;
  font-weight: 650;
  color: var(--planner-ink);
}
.packing-goal-controls :deep(.el-card__body > .el-radio-group) {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 3px;
  padding: 3px;
  background: #edf2f6;
  border-radius: 0;
}
.packing-goal-controls :deep(.el-radio-button__inner) {
  display: grid;
  align-items: center;
  width: 100%;
  height: 100%;
  padding: 6px 12px;
  border: 0;
  border-radius: 0;
  background: transparent;
  color: var(--planner-muted);
  font: 500 13px/1.45 var(--font-ui);
  white-space: normal;
  box-shadow: none;
}
.packing-goal-controls :deep(.el-radio-button.is-active .el-radio-button__inner) {
  background: #fff;
  color: var(--planner-accent);
  font-weight: 650;
  box-shadow: 0 1px 4px #20326921;
}
.packing-goal-controls :deep(.el-radio-button__original-radio:focus-visible + .el-radio-button__inner) {
  outline: 2px solid var(--planner-accent);
}
.packing-goal-fields {
  display: flex;
  flex-wrap: wrap;
  margin-inline-start: auto;
  min-width: 0;
  gap: 10px 20px;
}
.packing-goal-controls .packing-goal-fields :deep(.el-form-item) {
  min-width: 0;
  margin-bottom: 0;
}
.packing-goal-controls .packing-goal-fields :deep(.el-form-item:last-child) {
  display: flex;
  gap: 6px 14px;
  align-items: center;
}
.packing-goal-controls .packing-goal-fields :deep(.el-form-item:last-child .el-form-item__label) {
  margin: 0;
  font-size: 13px;
  white-space: nowrap;
}
.packing-goal-fields :deep(.el-radio-group) { gap: 4px 18px; }
.packing-goal-fields :deep(.el-radio) { margin: 0; }
.packing-goal-fields :deep(.el-radio__label) { padding-left: 6px; font-size: 13px; }
.is-fixed .packing-goal-fields {
  display: grid;
  grid-template-columns: 1.25fr 0.85fr 1fr 1.05fr;
  width: 100%;
  align-items: end;
}
.is-fixed .packing-goal-fields :deep(.el-form-item:last-child) { display: block; }
.is-fixed .packing-goal-fields :deep(.el-form-item:last-child .el-form-item__label) { margin-bottom: 4px; }
.packing-goal-controls p {
  width: 100%;
  margin: 0;
  color: var(--planner-muted);
  font-size: 12px;
  line-height: 1.55;
}
@container (max-width: 890px) {
  .packing-goal-fields { margin-inline-start: 0; }
  .is-fixed .packing-goal-fields { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  .is-fixed .packing-goal-fields :deep(.el-form-item:last-child) { grid-column: 1 / -1; }
}
@container (max-width: 575px) {
  .packing-goal-controls :deep(.el-card__body) { padding: 12px; }
  .packing-goal-controls :deep(.el-card__body > .el-radio-group) { width: 100%; }
  .packing-goal-controls :deep(.el-radio-button__inner) { padding: 5px 6px; min-height: 44px; }
  .packing-goal-fields :deep(.el-radio) { min-height: 44px; }
  .is-fixed .packing-goal-fields { grid-template-columns: minmax(0, 1fr); }
}
@media (pointer: coarse) {
  .packing-goal-controls :deep(.el-radio-button__inner), .packing-goal-fields :deep(.el-radio) { min-height: 44px; }
}
</style>
