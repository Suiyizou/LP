import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import vm from 'node:vm';
import { packingReportSummary } from '../src/utils/reportSummary.js';
import { paginateReport } from '../src/utils/reportPagination.js';
import { translateUiText } from '../src/i18n/uiText.js';

// Exercise the real canvas layout without starting a browser or exporting a PDF.
// This structural check supplements (does not replace) visual PDF review.
const source = (await fs.readFile(new URL('../src/services/exportReport.js', import.meta.url), 'utf8'))
  .replace(/^import .+;\r?$/gm, '').replace(/^export /gm, '');
const canvases = [];
const document = {
  createElement(tag) {
    assert.equal(tag, 'canvas');
    const canvas = { width: 0, height: 0, text: [] };
    const ctx = new Proxy({
      font: '20px Arial', canvas,
      fillText(text, x, y) { canvas.text.push({ text: String(text), x, y }); },
      measureText(text) {
        const fontSize = Number(String(this.font).match(/(\d+)px/)?.[1] || 20);
        return { width: [...String(text)].reduce((sum, char) => sum + (/[^\x00-\x7f]/.test(char) ? fontSize : fontSize * .52), 0) };
      },
    }, { get(target, name) { return name in target ? target[name] : () => {}; } });
    canvas.getContext = () => ctx;
    canvases.push(canvas);
    return canvas;
  },
};
const context = vm.createContext({
  document, packingReportSummary, translateUiText,
  localizeCanvasContext(ctx, locale) { ctx.__cargoPlannerLocale = locale; return ctx; },
  translateLegacyText: text => text,
});
vm.runInContext(`${source}\nglobalThis.renderSummaryForTest = renderPackingSummaryCanvas;`, context);
const container = { id: '40hq', name: '40HQ', lengthCm: 1200, widthCm: 235, heightCm: 270, referencePrice: 4000, referenceCurrency: 'USD' };
const cargos = Array.from({ length: 12 }, (_, cargoIndex) => ({
  id: `cargo-${cargoIndex}`, name: `Cargo ${cargoIndex + 1}`, quantity: 10,
  lengthCm: 40, widthCm: 30, heightCm: 20, weightKg: 3,
  loadRequirement: cargoIndex < 2 ? 'required' : 'optional',
}));
const options = { cargos, container, evaluation: {
  loadingGoal: { mode: 'fixed-capacity', containerId: '40hq', containerCount: 1, optionalObjective: 'volume' },
  boxes: 1, requiredFulfilled: true, searchStopped: true,
  packedBoxes: [{ container, placed: cargos.map((cargo, cargoIndex) => ({ cargoId: cargo.id, cargoIndex, groupQuantity: cargoIndex < 2 ? 10 : 2 })) }],
} };
for (const locale of ['zh-CN', 'en-US']) {
  const canvas = context.renderSummaryForTest({ ...options, locale });
  assert.ok(canvas.text.length > 60);
  assert.ok(canvas.text.every(item => item.y >= 0 && item.y < canvas.height), 'all report text stays within the canvas');
  assert.ok(canvas.text.every(item => !/^report\./.test(item.text)), 'all summary labels are translated');
  assert.ok(canvas.text.some(item => item.text.includes('40HQ')));
  assert.ok(canvas.text.some(item => item.text.includes('4000') || item.text.includes('4,000')));
  const pages = paginateReport(canvas.height, 2300, canvas.__reportPageBreaks);
  assert.equal(pages.reduce((n, page) => n + page.height, 0), canvas.height);
  for (const page of pages) {
    assert.ok(canvas.__reportPageBreaks.includes(page.y));
    assert.ok(canvas.__reportPageBreaks.includes(page.y + page.height));
  }
}
console.log('Fixed-goal report canvas bounds, translations and complete-card pagination checks passed.');
