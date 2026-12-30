<template>
  <label class="packing-goal-select" data-i18n-ignore>
    <span>{{ wt("packingGoal") }}</span>
    <select v-model="goal">
      <option value="smart">{{ wt("goalSmart") }}</option>
      <option value="overall">{{ wt("goalMaximum") }}</option>
      <option value="peak">{{ wt("goalPeak") }}</option>
    </select>
  </label>
</template>

<script setup lang="ts">
import { wt } from "./workspaceCopy";
const goal = defineModel<"smart" | "overall" | "peak">({ required: true });
</script>

<style scoped>
.packing-goal-select {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  flex-wrap: wrap;
  color: var(--planner-muted);
  font-size: 13px;
}
.packing-goal-select select {
  max-width: 100%;
  min-height: 34px;
  padding: 5px 8px;
  border: 1px solid var(--planner-line);
  border-radius: 0;
  background: white;
  color: var(--planner-ink);
  font: inherit;
}
@media (max-width: 760px), (pointer: coarse) {
  .packing-goal-select select {
    min-height: 44px;
  }
}
</style>
