import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { chromium } from '../../carrier-agent-lab/node_modules/playwright/index.mjs';

// This test stubs authentication only in an isolated browser context. The
// application, worker, geometry checks and result UI are the actual local code.
const baseUrl = process.env.PACKING_UI_URL || 'http://127.0.0.1:5177';
const output = path.resolve('../output/fixed-capacity');
const data = JSON.parse(await fs.readFile(path.join(output, 'result.json'), 'utf8'));
const user = { id: 'isolated-qa', username: 'isolated-qa', displayName: 'Packing UI QA', role: 'BUSINESS', partyRole: 'BUSINESS', status: 'ACTIVE' };
const browser = await chromium.launch({ headless: true });
try {
  const context = await browser.newContext({ viewport: { width: 1600, height: 1050 }, locale: 'zh-CN' });
  await context.route('**/api/**', route => route.fulfill({ contentType: 'application/json', body: JSON.stringify(route.request().url().endsWith('/auth/me') ? user : { items: [], content: [], total: 0 }) }));
  await context.addInitScript(({ user, source }) => {
    if (localStorage.getItem('isolated-packing-seeded')) return;
    localStorage.setItem('isolated-packing-seeded', 'true');
    localStorage.setItem('cargo-planner-auth-token', 'isolated-test-token');
    localStorage.setItem('cargo-planner-auth-user', JSON.stringify(user));
    localStorage.setItem('cargo-planner-auth-expires-at', '2099-01-01T00:00:00Z');
    localStorage.setItem('cargo-planner-locale', 'zh-CN');
    localStorage.setItem('cargo-planner-vue-state', JSON.stringify({
      cargos: source, utilizationPercent: 98, globalGapCm: 1,
      loadingGoal: { mode: 'fixed-capacity', containerId: '40hq', containerCount: 1, optionalObjective: 'volume' },
      searchMode: 'fast', priorityContainerIds: ['40hq'],
    }));
  }, { user, source: data.source });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  await page.goto(`${baseUrl}/planner/cargos`);
  await page.getByText('计算分组已启用 · 不新增实体木箱', { exact: true }).waitFor({ timeout: 30000 });
  assert.equal(await page.getByRole('dialog').count(), 0, 'no mandatory physical-crating dialog');
  await page.locator('.packing-goal-controls').screenshot({ path: path.join(output, 'loading-goal-ui.png') });
  // Run controls must be available on the cargo page, not only results.
  await page.locator('.packing-run-controls').waitFor({ timeout: 10000 });
  assert.equal(await page.getByRole('button', { name: '取消计算', exact: true }).isVisible(), true);
  await page.getByRole('menuitem', { name: '02 计算方案' }).click();
  await page.getByText('必装货已全部装入；选装货详见数量对账。', { exact: true }).waitFor({ timeout: 180000 });
  await page.locator('.packing-run-controls').waitFor({ state: 'hidden', timeout: 180000 });
  const text = await page.locator('body').innerText();
  assert.match(text, /2208/);
  assert.match(text, /选装/);
  assert.doesNotMatch(text, /必须先完成木箱/);
  const hydraulicRow = page.getByRole('row').filter({ hasText: '液压热转印机' }).first();
  const pneumaticRow = page.getByRole('row').filter({ hasText: '气动热转印机' }).first();
  console.log('Optional reconciliation:', await hydraulicRow.innerText(), await pneumaticRow.innerText());
  assert.match(await hydraulicRow.innerText(), /7\s+1\s+6/, 'hydraulic requested/loaded/remaining');
  assert.match(await pneumaticRow.innerText(), /2\s+1\s+1/, 'pneumatic requested/loaded/remaining');
  await page.locator('.planner-section').screenshot({ path: path.join(output, 'single-container-result-ui.png') });
  assert.deepEqual(errors, []);
  console.log('PASS full Vue UI + real worker: fixed one-container goal, required/optional rows, no physical-crate gate, run controls and reconciliation');

  // Mount the actual run-controls component with elapsed props. No production
  // timer is changed and no five-minute wall-clock sleep is needed.
  await page.route('**/__packing_controls_test', r => r.fulfill({ contentType: 'text/html', body: '<div id="controls"></div>' }));
  await page.goto(`${baseUrl}/__packing_controls_test`);
  await page.evaluate(async () => {
    const { createApp, h, reactive } = await import('/node_modules/.vite/deps/vue.js');
    const { default: RunControls } = await import('/src/components/PackingRunControls.vue');
    window.controlEvents = [];
    window.controlState = reactive({ loading: true, elapsedSeconds: 301, activityAgeSeconds: 65, eta: null, hasFeasible: false, searchMode: 'standard' });
    createApp({ render: () => h(RunControls, { ...window.controlState,
      onFast: () => window.controlEvents.push('fast'), onCancel: () => window.controlEvents.push('cancel'), onUseCurrent: () => window.controlEvents.push('use-current') }) }).mount('#controls');
  });
  await page.getByText('已计算超过 5 分钟，任务仍在继续', { exact: true }).waitFor();
  assert.equal(await page.getByRole('button', { name: '停止并查看当前方案', exact: true }).isDisabled(), true);
  await page.getByRole('button', { name: '继续精算', exact: true }).click();
  await page.getByRole('button', { name: '重启为快速模式', exact: true }).click();
  await page.evaluate(() => { window.controlState.hasFeasible = true; window.controlState.eta = { minSeconds: 120, maxSeconds: 360 }; });
  await page.getByText('预计还需 2–6 分钟（动态估算，非截止时间）', { exact: true }).waitFor();
  await page.getByRole('button', { name: '停止并查看当前方案', exact: true }).click();
  await page.getByRole('button', { name: '取消计算', exact: true }).click();
  assert.deepEqual(await page.evaluate(() => window.controlEvents), ['fast', 'use-current', 'cancel']);
  await page.screenshot({ path: path.join(output, 'long-running-controls-ui.png') });
  console.log('PASS five-minute notice, honest unknown ETA / bounded ETA display, disabled infeasible output and all run-control events');
} finally { await browser.close(); }
