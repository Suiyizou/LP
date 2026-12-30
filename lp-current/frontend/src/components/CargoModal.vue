<template>
  <el-dialog
    :model-value="dialogVisible"
    @update:model-value="dialogVisible = $event"
    class="planner-dialog workspace-el-dialog"
    width="min(640px, calc(100vw - 32px))"
    align-center
    destroy-on-close
    @closed="emit('close')"
  >
    <template #header>
      <div class="dialog-title">
        <p>货物录入</p>
        <h2>{{ model.id ? "编辑货物" : "新增货物" }}</h2>
      </div>
    </template>
    <el-form :model="model" label-position="top" class="planner-entry-form"
      ><fieldset class="planner-entry-section">
        <legend>{{ wt("cargoIdentity") }}</legend>
        <div class="element-form-grid cargo-identity">
          <el-form-item class="span-2" label="名称" required>
            <el-input v-model.trim="model.name" placeholder="例如：纸箱 A" clearable />
          </el-form-item>
          <el-form-item class="span-2" label="型号/规格">
            <el-input
              v-model.trim="model.model"
              :placeholder="wt('cargoModelPlaceholder')"
              clearable
            />
          </el-form-item>
        </div>
      </fieldset>
      <fieldset class="planner-entry-section">
        <legend>{{ wt("cargoMeasurements") }}</legend>
        <div class="element-form-grid cargo-measurements">
          <el-form-item label="长 cm" required>
            <el-input-number
              v-model="model.lengthCm"
              :min="1"
              :step="0.1"
              :precision="1"
              controls-position="right"
            />
          </el-form-item>
          <el-form-item label="宽 cm" required>
            <el-input-number
              v-model="model.widthCm"
              :min="1"
              :step="0.1"
              :precision="1"
              controls-position="right"
            />
          </el-form-item>
          <el-form-item label="高 cm" required>
            <el-input-number
              v-model="model.heightCm"
              :min="1"
              :step="0.1"
              :precision="1"
              controls-position="right"
            />
          </el-form-item>
          <el-form-item label="数量" required>
            <el-input-number
              v-model="model.quantity"
              :min="1"
              :step="1"
              :precision="0"
              controls-position="right"
            />
          </el-form-item>
          <el-form-item label="单重 kg" required>
            <el-input-number
              v-model="model.weightKg"
              :min="0"
              :step="0.1"
              :precision="6"
              controls-position="right"
            />
            <small v-if="!weightReady" role="status">{{ ui("cargo.missingWeight") }}</small>
          </el-form-item>
        </div>
      </fieldset>
      <fieldset class="planner-entry-section">
        <legend>{{ wt("cargoHandling") }}</legend>
        <div class="element-form-grid">
          <el-form-item :label="ui('cargo.packageType')">
            <el-select
              popper-class="business-select-popper workspace-select-popper"
              v-model="packageType"
            >
              <el-option :label="ui('cargo.normal')" value="normal" />
              <el-option :label="ui('cargo.pallet')" value="pallet" />
            </el-select>
          </el-form-item>
          <el-form-item class="span-2" :label="ui('cargo.constraints')">
            <el-checkbox-group v-model="handlingConstraints" class="cargo-constraint-options">
              <el-checkbox value="nonStack">{{ ui("cargo.nonstack") }}</el-checkbox>
              <el-checkbox value="keepUpright" :disabled="model.noRotate">{{ ui("cargo.upright") }}</el-checkbox>
              <el-checkbox value="noRotate">{{ ui("cargo.noRotate") }}</el-checkbox>
            </el-checkbox-group>
            <small class="cargo-constraint-help">{{ ui("cargo.constraintsHelp") }}</small>
          </el-form-item>
          <el-form-item class="span-2" label="颜色设置">
            <div class="element-color-row">
              <el-color-picker v-model="colorValue" />
              <el-tag effect="plain">{{
                model.color ? wt("customColor") : wt("automaticColor")
              }}</el-tag>
              <el-button :icon="RefreshLeft" @click="useAutoColor">使用系统推荐色</el-button>
            </div>
          </el-form-item>
        </div>
      </fieldset></el-form
    >
    <template #footer>
      <el-button @click="dialogVisible = false">{{ wt("cancel") }}</el-button>
      <el-button type="primary" :disabled="!weightReady" @click="submit">{{ model.id ? ui("cargo.saveChanges") : ui("cargo.addItem") }}</el-button>
    </template>
  </el-dialog>
</template>

<script setup>
import { wt } from "./workspace/workspaceCopy";
import { computed, reactive, watch, ref } from "vue";
import { RefreshLeft } from "@element-plus/icons-vue";
import { uid } from "../utils/format";
import { cargoConstraintFlags, cargoHandlingUnitType } from "../utils/cargoConstraints";
import { currentLocale } from "../i18n";
import { translateUiText } from "../i18n/uiText";

const props = defineProps({ cargo: { type: Object, default: null } });
const emit = defineEmits(["close", "save"]);
const dialogVisible = ref(true);

function ui(key, params) {
  return translateUiText(key, currentLocale.value, params);
}

const model = reactive(defaultCargo());
const colorValue = computed({
  get: () => model.color || "#4e8fd0",
  set: (value) => {
    model.color = value;
  }
});
const packageType = computed({
  get: () => cargoHandlingUnitType(model),
  set: (value) => {
    const nextType = value === "pallet" ? "pallet" : "normal";
    const previousType = cargoHandlingUnitType(model);
    model.type = nextType;
    if (nextType === "pallet") model.packageInfo = palletPackageInfo(model.packageInfo);
    else if (previousType === "pallet") model.packageInfo = null;
  }
});
const handlingConstraints = computed({
  get: () =>
    [model.nonStack ? "nonStack" : "", model.keepUpright ? "keepUpright" : "", model.noRotate ? "noRotate" : ""].filter(Boolean),
  set: (values) => {
    model.nonStack = values.includes("nonStack");
    model.noRotate = values.includes("noRotate");
    model.keepUpright = model.noRotate || values.includes("keepUpright");
  }
});

watch(
  () => props.cargo,
  (cargo) => {
    const next = cargo ? { ...cargo } : defaultCargo();
    const flags = cargoConstraintFlags(next);
    Object.assign(model, defaultCargo(), next, {
      type: cargoHandlingUnitType(next),
      nonStack: flags.nonStack,
      noRotate: Boolean(flags.noRotate),
      keepUpright: flags.keepUpright
    });
  },
  { immediate: true }
);

function defaultCargo() {
  return {
    id: "",
    name: "",
    model: "",
    lengthCm: 60,
    widthCm: 40,
    heightCm: 35,
    quantity: 10,
    weightKg: undefined,
    totalWeightKg: null,
    loadRequirement: "required",
    type: "normal",
    nonStack: false,
    keepUpright: false,
    noRotate: false,
    packageInfo: null,
    color: ""
  };
}

function palletPackageInfo(packageInfo) {
  return {
    ...(packageInfo && typeof packageInfo === "object" ? packageInfo : {}),
    handlingUnitType: "pallet",
    packageUnit: "pallet"
  };
}

function useAutoColor() {
  model.color = "";
}

const weightReady = computed(() => Number.isFinite(model.weightKg) && model.weightKg > 0);

function submit() {
  if (!weightReady.value) return;
  if (!String(model.name || "").trim()) return;
  const type = packageType.value;
  emit("save", {
    ...model,
    ...(model.rotatable != null ? {rotatable:!model.noRotate}:{}),
    type,
    nonStack: Boolean(model.nonStack),
    keepUpright: Boolean(model.noRotate || model.keepUpright),
    noRotate: Boolean(model.noRotate),
    packageInfo:
      type === "pallet" ? palletPackageInfo(model.packageInfo) : model.packageInfo || null,
    id: model.id || uid("cargo")
  });
}
</script>

<style scoped>
.cargo-constraint-options {
  display: flex;
  flex-wrap: wrap;
  gap: 10px 24px;
}

.cargo-constraint-help {
  display: block;
  width: 100%;
  margin-top: 6px;
  color: #64748b;
  line-height: 1.5;
}
</style>

<style scoped src="./workspace/plannerEntryForm.css"></style>

<style scoped src="./workspace/workspaceElementDialog.css"></style>
