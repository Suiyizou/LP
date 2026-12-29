'use strict';
const fs = require('node:fs');
const path = require('node:path');
const {execFileSync} = require('node:child_process');
const assert = require('node:assert/strict');

// Keep the original direct-entry bundle for side-by-side timing comparisons.
const cwd = path.resolve(__dirname, '../../../tmp/lp-roles-142-20261216/frontend');
const output = path.join(cwd, 'dist-booking-sso-latest');
assert.equal(fs.realpathSync(cwd), cwd);
if (fs.existsSync(output)) assert.equal(fs.realpathSync(output), output);
// BusinessAssistantPage now only owns the session boundary. Its child
// renders the tools dialog and CopilotOutcome renders the conversation link.
const read = file => fs.readFileSync(path.join(cwd, 'src', file), 'utf8');
assert.match(read('modules/shipments/pages/BusinessAssistantPage.vue'), /<CopilotDesk\b/);
for (const file of ['features/businessAssistant/CopilotDesk.vue',
                    'features/businessAssistant/CopilotOutcome.vue',
                    'components/workspace/WorkspaceNavigation.vue',
                    'components/WorkbenchPortal.vue',
                    'modules/customer-space/CustomerSurfaceHost.vue']) {
  const entry = read(file);
  assert.match(entry, /useBookingEntry\(\)/, 'Missing booking entry helper in ' + file);
  assert.match(entry, /href="\/oidc\/booking"[^>]*@click="openBooking"/,
    'Apply lp-workbench.patch to the local LP frontend snapshot first: ' + file);
}
const env = Object.fromEntries(Object.entries(process.env).filter(([key]) => !/^VITE_/i.test(key)));
execFileSync(process.execPath, [path.join(cwd, 'node_modules/vite/bin/vite.js'),
  'build', '--outDir', output, '--logLevel', 'warn'], {
  cwd, windowsHide:true, stdio:'inherit',
  env:{...env, VITE_TRACKING_ADAPTER_MODE:'LOCAL_QUEUE', VITE_CACHE_DIR:'.vite-local'}
});
console.log('LP workbench:', output);
