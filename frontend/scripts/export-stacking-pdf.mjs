import fs from 'node:fs/promises';
import path from 'node:path';
import { chromium } from '../../carrier-agent-lab/node_modules/playwright/index.mjs';

const data = JSON.parse(await fs.readFile('../output/packing-stacking/result.json', 'utf8'));
const output = path.resolve('../output/pdf/packing-stacked-five-cargos.pdf');
await fs.mkdir(path.dirname(output), { recursive: true });
const browser = await chromium.launch({ headless: true });
try {
  const page = await browser.newPage({ acceptDownloads: true });
  await page.route('**/__packing_report', route => route.fulfill({ contentType: 'text/html', body: '<html><body>装箱方案导出</body></html>' }));
  await page.goto('http://127.0.0.1:5177/__packing_report');
  const pending = page.waitForEvent('download', { timeout: 120000 });
  await page.evaluate(async ({ prepackingPlan, evaluation }) => {
    const { exportPackingReport } = await import('/src/services/exportReport.js');
    await exportPackingReport({
      format: 'pdf', container: evaluation.container, evaluation,
      placements: evaluation.packedBoxes[0].placed, cargos: prepackingPlan.cargos,
      prepackingPlan, boxIndex: 1, utilizationPercent: 98, globalGapCm: 1,
      showMassBalance: true, locale: 'zh-CN', userName: '五类货物堆叠验证',
      taskId: 'STACKING-5-CARGOS', includeRemainingSpace: false,
    });
  }, data);
  const download = await pending;
  await download.saveAs(output);
  console.log(output);
} finally { await browser.close(); }
