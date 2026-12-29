<script setup>
import { onBeforeUnmount, onMounted, ref, watch } from 'vue';
import { PackingSceneRenderer } from '../visualization/packingSceneRenderer';
import { buildPackingSceneData } from '../visualization/packingSceneData';
import { resolveBalanceState } from '../visualization/packingSceneBalance';

const props = defineProps({
  container: Object,
  placements: Array,
  pass: Boolean,
  locale: String,
  unavailable: String,
});
const host = ref(null),
  failed = ref(false);
let scene;
function draw() {
  if (!scene) return;
  const data = { container: props.container, placements: props.placements };
  const state = resolveBalanceState(data);
  // Use the independent rail verdict for the marker and no sea-specific thresholds.
  state.sphereColor = state.color = props.pass ? '#1968cd' : '#d33123';
  scene.update(buildPackingSceneData(data), state, {
    showLabels: props.placements.length <= 30,
    showAxes: false,
    showClearanceEnvelope: false,
    showCenter: true,
    showMassBalance: true,
    locale: props.locale,
  });
}
onMounted(() => {
  try {
    scene = new PackingSceneRenderer(host.value);
    draw();
    scene.zoom(host.value.clientWidth < 410 ? 0.9 : 0.7);
  } catch {
    failed.value = true;
    scene?.dispose();
    scene = null;
  }
});
watch(() => [props.placements, props.locale, props.pass], draw);
onBeforeUnmount(() => scene?.dispose());
</script>
<template>
  <div ref="host" class="rail-scene">
    <span v-if="failed" role="alert">{{ unavailable }}</span>
  </div>
</template>
<style scoped>
.rail-scene {
  width: 100%;
  height: clamp(260px, 32vh, 440px);
  display: grid;
  place-items: center;
  overflow: hidden;
}
.rail-scene :deep(canvas) {
  display: block;
  max-width: 100%;
  touch-action: none;
}
</style>
