import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import ts from "typescript";
import { parse, compileScript } from "@vue/compiler-sfc";
import * as vue from "vue";
import { renderToString } from "vue/server-renderer";
import { createI18n } from "vue-i18n";
import { workspaceRefinementMessages } from "../src/i18n/workspaceRefinementMessages.js";

const { descriptor } = parse(readFileSync(new URL("../src/components/PanelSectionSummary.vue", import.meta.url), "utf8"));
const compiled = compileScript(descriptor, { id: "panel-section", inlineTemplate: true }).content;
const code = ts.transpileModule(compiled, {
  compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS }
}).outputText;

const sample = {
  bays: 3, flatCount: 100, edgeCount: 28, lengthCm: 903, widthCm: 228, heightCm: 230,
  frontFreeCm: 145.1, rearFreeCm: 155.1, densityPercent: 92.21, minSupportPercent: 98.5,
  accessStatus: "review", doorHeightCm: 226.1
};

async function render(locale, section) {
  const i18n = createI18n({ locale, legacy: false, messages: workspaceRefinementMessages });
  const exports = {};
  const imports = {
    vue,
    "@element-plus/icons-vue": { WarningFilled: () => null },
    "./workspace/workspaceCopy": { wt: (key, args) => i18n.global.t("workspaceV2." + key, args) }
  };
  new Function("exports", "require", code)(exports, key => imports[key]);
  const app = vue.createSSRApp(exports.default, { boxIndex: 2, containerName: "20GP", section });
  app.component("el-icon", () => null);
  return renderToString(app);
}

test("panel layout keeps both end gaps distinct and warns about edge loads and door height", async () => {
  const html = await render("zh-CN", sample);
  for (const text of ["第 2 柜", "平放 100", "侧放 28", "903 × 228 × 230", "92.21%", "98.5%",
    "箱头余长", "145.1 cm", "箱尾余长", "155.1 cm", "未扣除加固", "段内紧密度",
    "侧放承重", "226.1 cm", "分件进柜", "柜内起升", "现场放行"]) assert.ok(html.includes(text), text);
  assert.ok(!html.includes("300.2 cm"));
});
test("English all-flat sample at the door height keeps trial notice without false warnings", async () => {
  const html = await render("en-US", { ...sample, flatCount: 128, edgeCount: 0, heightCm: 226.1, accessStatus: "pass" });
  assert.match(html, /Container 2/);
  assert.match(html, /Estimate only/);
  assert.match(html, /Section density/);
  assert.doesNotMatch(html, /Check load capacity|Stack exceeds|workspaceV2|[\u4e00-\u9fff]/);
});

test("the geometric limit differs from local section density", async () => {
  const html = await render("zh-CN", { ...sample, bays: 1, panelLengthCm: 300, boxLengthCm: 590 });
  assert.match(html, /20GP/);
  assert.match(html, /50\.85%/);
  assert.match(html, /92\.21%/);
});
