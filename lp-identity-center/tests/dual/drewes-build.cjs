// Build the Drewes workbench in a disposable local copy. Reuse the LP
// OIDC client and the Drewes application's own pages and dependencies.
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const {execFileSync} = require('node:child_process');
const tmp = path.resolve(__dirname, '../../../tmp');
const drewes = path.join(tmp, 'shipment-assignment-release-20261211/source-drewes/frontend');
const lp = path.join(tmp, 'lp-roles-142-20261216/frontend/src');
const lab = path.join(tmp, 'drewes-oidc-lab');
const marker = path.join(lab, '.drewes-lab');
if (!fs.existsSync(lab)) {
  fs.mkdirSync(lab);
  fs.writeFileSync(marker, 'local-only', {flag:'wx'});
}
assert.equal(fs.realpathSync(lab), lab);
assert.equal(fs.readFileSync(marker, 'utf8'), 'local-only');
fs.writeFileSync(path.join(lab,'.gitignore'), '*\n');
for (const dir of ['src', 'scripts', 'public', 'dist']) {
  const file = path.join(lab, dir);
  if (fs.existsSync(file)) assert.equal(fs.realpathSync(file), file);
}
for (const file of ['src','public','scripts/tracking-build-metadata.mjs','package.json',
                    'index.html','vite.config.js','tsconfig.json','tsconfig.vue.json']) {
  fs.cpSync(path.join(drewes,file), path.join(lab,file), {recursive:true});
}
const deps = fs.realpathSync(path.join(drewes, 'node_modules'));
const linked = path.join(lab, 'node_modules');
if (!fs.existsSync(linked)) fs.symlinkSync(deps, linked, 'junction');
assert.equal(fs.realpathSync(linked), deps);
for (const file of ['services/identityCenter.js','services/identityMode.js','services/identityRouting.js',
                    'services/bookingEntry.js','public/serviceCatalog.js','public/routes.js','main.js',
                    'modules/customer-space/useCustomerSurface.js','modules/customer-space/CustomerSurfaceHost.vue',
                    'services/customerIdentity.js','services/authSession.js','services/customerSession.js',
                    'components/IdentityNotice.vue','i18n/identityMessages.js','ApplicationEntry.vue','router.js']) {
  fs.copyFileSync(path.join(lp,file), path.join(lab,'src',file));
}

// Fail on a changed baseline rather than silently shipping a broken integration.
function edit(file, replacements) {
  const target = path.join(lab, 'src', file);
  let source = fs.readFileSync(target,'utf8').replaceAll('\r\n','\n');
  for (const [old, replacement] of replacements) {
    const next = source.replace(old, replacement);
    assert.notEqual(next, source, 'Patch does not match ' + file + ': ' + String(old));
    source=next;
  }
  fs.writeFileSync(target,source);
}
// Reuse just the booking translations. Preserve the Drewes site's brand,
// company details and any unrelated local copy.
function shareCopy(file, pattern, count) {
  const entries = fs.readFileSync(path.join(lp,file), 'utf8').replaceAll('\r\n','\n').match(pattern);
  assert.equal(entries?.length, count, file);
  let index = 0;
  edit(file, [[pattern, () => entries[index++]]]);
  assert.equal(index, count, file);
}
shareCopy('i18n/publicSiteMessages.js',
  /^      (?:accessExternal|footerBooking): .+$|^      bookingLabel:[\s\S]*?(?=^      services:)|^        booking: [\s\S]*?(?=^        operations:)/gm, 8);
shareCopy('i18n/publicEditorialMessages.js', /^      booking: [\s\S]*?(?=^      operations:)/gm, 2);
shareCopy('i18n/publicServiceDetailMessages.js', /^  booking: [\s\S]*?(?=^  operations:)/gm, 1);
edit('components/public/PublicSiteFooter.vue', [
  ['href="/services/booking"', 'href="/oidc/booking" target="_blank" rel="noopener noreferrer"']
]);
edit('components/public/ServiceDetailPage.vue', [
  ['{{ externalHost }}','Auto-booking'],
  [/const externalHost = computed\([\s\S]*?\n\);\n/,'']
]);
edit('services/identityMode.js', [['window.location.origin','"https://localhost:19443"']]);
edit('services/identityCenter.js', [['"?app=lp"', '"?app=drewes"']]);
edit('i18n/identityMessages.js', [['Sign out of LP', 'Sign out of Drewes'], ['LP 功能', 'Drewes 功能'], ['LP services', 'Drewes services']]);
edit('components/IdentityNotice.vue', [
  ['<img src="/brand/logistics-plus-tagline.png" alt="Logistics Plus" width="175" />','<strong>DrewesLogistics</strong>']
]);
edit('OperationsEntry.vue', [
  ['import { fetchAdminMe, logoutAdmin } from "./services/adminApi";', 'import { identityAction } from "./services/identityCenter.js";'],
  [/async function initializeAuth\(\) \{[\s\S]+?\n\}/,
    'async function initializeAuth() {\n  currentUser.value = storedUser();\n  authChecked.value = true;\n}'],
  [/async function handleLogout\(\) \{[\s\S]+?\n\}/,
    'async function handleLogout() { return identityAction("logout"); }']
]);
const identityImports = (prefix) => `import { canUse, identityAction } from "${prefix}/services/identityCenter.js";
import { useBookingEntry } from "${prefix}/services/bookingEntry.js";
import { identityText } from "${prefix}/i18n/identityMessages.js";
const { showBookingConsent, openBooking } = useBookingEntry();`;
const switchItem = `<el-dropdown-item class="identity-switch" divided @click="identityAction('switch')">{{ identityText("switch",currentLocale) }}</el-dropdown-item>`;
edit('components/workspace/WorkspaceShell.vue', [
  ['<script setup>', `<script setup>
import { identityAction } from "../../services/identityCenter.js";
import { identityText } from "../../i18n/identityMessages.js";`],
  [`<el-dropdown-item divided @click="emit('logout')">`, `${switchItem}
              <el-dropdown-item class="identity-logout" @click="identityAction('logout')">`]
]);
edit('components/WorkbenchPortal.vue', [
  ['<script setup>', '<script setup>\n' + identityImports('..')],
  ['<el-dropdown-item class="portal-account-menu-logout" divided', switchItem+'\n              <el-dropdown-item class="portal-account-menu-logout identity-logout"'],
  ['index="04"', 'v-if="canUse(\'booking\')"\n            index="04"'],
  ['EXTERNAL BOOKING','OCEAN BOOKING'],
  [`:description="wt('bookingHint')"`, `:description="showBookingConsent ? identityText('bookingConsent',currentLocale) : wt('bookingHint')"`],
  ['to="/services/booking"', 'href="/oidc/booking" new-tab @click="openBooking"']
]);
edit('components/workspace/WorkspaceNavigation.vue', [
  ['<script setup>', '<script setup>\n' + identityImports('../..')],
  ['      <section\n        v-for="group in groups"', `      <a v-if="canUse('booking')" href="/oidc/booking" target="_blank" rel="noopener noreferrer"
         class="workspace-navigation__schedules" @click="openBooking"
         :title="identityText('booking',currentLocale) + (showBookingConsent ? ' · ' + identityText('bookingConsent',currentLocale) : '')">
        <WorkspaceIcon name="globe" /><span>{{ identityText("booking",currentLocale) }} ↗
          <small v-if="showBookingConsent" class="booking-disclosure">{{ identityText("bookingConsent",currentLocale) }}</small>
        </span>
      </a>
      <section
        v-for="group in groups"`],
  ['<style scoped>', `<style scoped>
.booking-disclosure {
  display:block; margin-top:4px; font-size:12px; line-height:1.5;
  font-weight:400; white-space:normal; overflow-wrap:anywhere;
}`]
]);
edit('i18n/workspaceRefinementMessages.js', [
  ['独立订舱平台','订舱平台'],['了解订舱入口与使用方式，在独立平台继续办理。','使用当前账号进入 Auto-booking，查询海运报价。'],
  ['独立账号登录','统一登录'],['平台单独管理','海运报价'],['查看订舱入口','进入订舱平台'],
  ['Separate booking platform','Booking platform'],
  ['Review the booking entrance and continue on the separate platform.', 'Open Auto-booking with your current account to check ocean freight rates.'],
  ['Separate account','Single sign-on'],['Managed separately','Freight rates'],['View booking entrance','Open booking']
]);
// Keep the Drewes customer modules and theme. The OIDC shell supports
// booking-only customers without probing their shipment list or showing a
// second, legacy sign-in form. There is no LP tracking tab at this site.
edit('modules/routes.js', [
  ['children: customerPages', `children: [...customerPages,
              { path: "limited", name: "customer-limited", component: { render: () => null },
                meta: { surface: "customer", roles: ["CUSTOMER"] } }
            ]`]
]);
edit('modules/customer-space/CustomerSurfaceHost.vue', [
  [/const tracking = computed\([\s\S]*?\n\);\n/,''],
  ['!tracking && route.path', 'route.path'],
  ['tracking.value ? "customerSurface.trackShipments" : ', ''],
  [/<button\n          v-if="business"\n          type="button"\n          class="customer-tracking-nav"[\s\S]*?<\/button>/, ''],
  [/t\("customerSurface.bookingRates"\)/g, 'identityText("booking",currentLocale)'],
  ['<style src="./customerWorkspaceTheme.css"></style>', '']
]);
const env = Object.fromEntries(Object.entries(process.env).filter(([key]) => !/^VITE_/i.test(key)));
execFileSync(process.execPath, [path.join(deps, 'vite/bin/vite.js'), 'build', '--logLevel', 'warn'], {
  cwd:lab, windowsHide:true, stdio:'inherit',
  env:{...env,VITE_TRACKING_ADAPTER_MODE:'LOCAL_QUEUE',VITE_CACHE_DIR:'.vite-local'}
});
console.log('Drewes workbench:',path.join(lab,'dist'));
