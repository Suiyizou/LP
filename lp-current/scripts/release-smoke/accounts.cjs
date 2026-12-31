const { chromium } = require("playwright");
const fs = require("fs"),
  path = require("path"),
  assert = require("node:assert/strict");
const { dist, output } = require("./workspace.cjs");
const origin = "http://127.0.0.1:39487";
const mime = {
  ".js": "text/javascript",
  ".svg": "image/svg+xml",
  ".css": "text/css",
  ".woff2": "font/woff2",
  ".html": "text/html",
  ".png": "image/png",
};
const staff = [
  ["管理员", "lp.demo", "ADMIN"],
  ["林晓", "lin.xiao", "BUSINESS"],
  ["顾远", "gu.yuan", "BUSINESS"],
  ["陈屿", "chen.yu", "BUSINESS"],
  ["许宁", "xu.ning", "OVERSEA_AGENT"],
  ["王森", "wang.sen", "OVERSEA_AGENT"],
].map(([displayName, username, role], i) => ({ id: 8 + i, displayName, username, role, status: "ACTIVE" }));
const clients = [
  "远帆机械（演示）",
  "海澄电子（演示）",
  "启明工业（演示）",
  "星河精密（演示）",
  "澜舟科技（演示）",
].map((displayName, i) => ({
  id: i % 2 ? String(101 + i) : 101 + i,
  displayName,
  username: "demo.client0" + (i + 1),
  clientCode: "LP-" + (125 + i * 3),
  status: "ACTIVE",
  partyRole: "SHIPPER",
  shipmentCount: [12, 7, 4, 0, 3][i],
  overseaAgentDisplayName: ["许宁", "王森", "许宁", null, "王森"][i],
}));
const grants = ["packing", "rail", "tracking", "business", "schedules", "forecast", "booking"];
const version = "V".repeat(43);
const all = (items) => ({ items, total: items.length, page: 1, pageSize: 20 });
async function check(browser, role) {
  const ctx = await browser.newContext({ viewport: { width: 1540, height: 900 }, locale: "zh-CN" });
  const user = staff.find((s) => s.role === role);
  const subject = "internal:" + user.id,
    identity = role === "ADMIN" ? "admin" : "employee";
  const requests = [],
    errors = [];
  await ctx.route("**/*", async (r) => {
    const u = new URL(r.request().url());
    if (u.origin !== origin) return r.abort();
    const p = decodeURIComponent(u.pathname),
      send = (json) => r.fulfill({ json });
    if (p === "/oidc/session")
      return send({
        version,
        kind: "internal",
        subject,
        role: identity,
        displayName: user.displayName,
        bookingEnabled: true,
        bookingIntent: "intent",
        permissions: grants,
        revision: 1,
        session: {
          token: version,
          expiresAt: new Date(Date.now() + 3600000).toISOString(),
          deviceLimit: 5,
          user,
        },
      });
    if (p.endsWith("/auth/me") || p.endsWith("/admin/me")) return send(user);
    if (p.endsWith("/auth/menu-permissions")) return send({ revision: 1, subject, permissions: grants });
    if (p.startsWith("/api/") || p.startsWith("/oidc/")) {
      requests.push(p);
      if (p.endsWith("/business/customers/101")) return send(clients[0]);
      if (p.endsWith("/business/customers"))
        return send(
          all(
            role === "OVERSEA_AGENT"
              ? clients.filter((c) => c.overseaAgentDisplayName === user.displayName)
              : clients,
          ),
        );
      if (p.endsWith("/business/customers/transfer-agents"))
        return send(all(staff.slice(4).map((s) => ({ ...s, linkedCustomerCount: 2, customerCount: 2 }))));
      if (p.endsWith("/admin/employees")) return send(all(staff.slice(0, 4)));
      if (p.endsWith("/admin/platform-info"))
        return send(
          all(
            clients.map((c, i) => ({
              customerId: c.id,
              customerDisplayName: c.displayName,
              customerUsername: c.username,
              customerStatus: c.status,
              agentDisplayName: c.overseaAgentDisplayName,
              agentUserId: c.overseaAgentDisplayName ? (c.overseaAgentDisplayName === "许宁" ? 12 : 13) : null,
              businessDisplayName: staff[1 + (i % 3)].displayName,
              businessUserId: 9 + (i % 3),
            })),
          ),
        );
      if (p.endsWith("/oidc/manage/users"))
        return send({
          users: staff
            .slice(0, 4)
            .map((s, i) => ({
              ...s,
              role: i ? "employee" : "admin",
              revision: 1,
              subject: "internal:" + s.id,
              allowed: grants,
              permissions: grants,
              assignedCustomers: [],
            }))
            .concat(
              clients.map((c) => ({
                ...c,
                role: "customer",
                revision: 1,
                subject: "customer:" + c.id,
                allowed: ["business"],
                permissions: ["business"],
                assignedCustomers: [],
              })),
            ),
        });
      return send(all([]));
    }
    const f = path.join(dist, /^\/(assets|brand|fonts)\//.test(p) ? p : "index.html");
    if (!f.startsWith(dist + path.sep) || !fs.existsSync(f)) return r.fulfill({ status: 404, body: "" });
    return r.fulfill({ path: f, contentType: mime[path.extname(f)] || "application/octet-stream" });
  });
  const page = await ctx.newPage();
  page.setDefaultTimeout(6000);
  page.on("pageerror", (e) => errors.push(e.message));
  const wait = async (ms = 500) => page.waitForTimeout(ms);
  const shot = async (k) => {
    await wait(260);
    await page.screenshot({ path: path.join(output, role + "-" + k + ".png") });
  };
  const opened = page.locator('[data-group="business"]'),
    tabs = page.locator(".management-tabs");
  const go = async (p) => {
    await page.goto(origin + p);
    await wait(1300);
  };
  const switchTo = async (to, scope = tabs) => {
    await scope
      .locator('a[href="' + to + '"]')
      .first()
      .click();
    await wait(640);
    assert.equal(new URL(page.url()).pathname, to);
    assert.equal(await opened.locator("a.is-active").count(), 1);
  };
  try {
    if (role === "ADMIN") {
      await go("/workspace/schedules");
      await wait(1100);
      await shot("schedules");
      const loaded = await page.evaluate(() =>
        performance
          .getEntriesByType("resource")
          .some((e) => e.name.includes("SailingSchedulesPage-routing-loading-")),
      );
      console.log("schedule overlay", loaded, (await page.locator("body").innerText()).slice(-220));
      assert.ok(loaded);
      assert.match(await page.locator("body").innerText(), /查询船期/);
      assert.deepEqual(errors, []);
    }
    await go("/customers/directory");
    await opened.waitFor();
    console.log(
      role,
      "items",
      await opened.locator("a").allTextContents(),
      "tabs",
      await tabs.locator("a").allTextContents(),
    );
    assert.equal(await page.locator('[data-group="admin"]').count(), 0);
    assert.equal(await opened.locator("a").count(), { ADMIN: 5, BUSINESS: 2, OVERSEA_AGENT: 1 }[role]);
    await shot("profiles");
    if (role === "ADMIN") {
      async function focused(selector, name, ref) {
        await page.locator(selector).first().click();
        await page.locator(".directory-focus").waitFor();
        await wait(680);
        const matched = page.locator(".directory-table .el-table__row");
        assert.equal(await matched.count(), 1);
        assert.ok((await matched.innerText()).includes(name));
        await shot(ref);
        await page.locator(".directory-focus button").click();
        await wait(500);
        assert.equal(await matched.count(), 11);
      }
      await focused(".profile-account-link", "demo.client01", "client");
      await switchTo("/customers/directory");
      await page.locator(".crm-name-link").first().click();
      await wait(860);
      await shot("profile");
      assert.equal(await page.locator('.customer-detail-header a[href^="/admin/users"]').count(), 1);
      await switchTo("/customers/directory");
      await page.locator(".crm-name-link").nth(1).click();
      await wait(750);
      assert.equal(new URL(page.url()).pathname, "/customers/directory/102");
      assert.equal(await page.locator('.customer-detail-header a[href^="/admin/users"]').count(), 1);
      await go("/customers/directory/101");
      assert.ok((await page.locator(".customer-detail-header").innerText()).includes(clients[0].displayName));
      await switchTo("/customers/agents");
      await shot("agents");
      await focused(".agent-account-link", "xu.ning", "staff");
      await switchTo("/admin/users");
      await shot("users");
      assert.equal(await page.locator(".directory-table .el-table__row").count(), 6);
      await switchTo("/admin/permissions");
      await shot("permissions");
      await switchTo("/customers/handover", opened);
      await switchTo("/admin/handovers");
      await shot("history");
      await switchTo("/admin/tickets", opened);
      await switchTo("/admin/files");
      await shot("records");
      await switchTo("/admin/overview", opened);
      await switchTo("/admin/audit");
      await switchTo("/admin/devices");
      await switchTo("/admin/announcements", opened);
      await switchTo("/admin/system");
      await shot("settings");
      await go("/admin/users?tab=customers&account=internal%3A12");
      assert.equal(await page.locator(".directory-table .el-table__row").count(), 0);
      await go("/admin/employees");
      assert.match(page.url(), /admin\/users\?tab=internal/);
      await shot("internal");
      await go("/admin/platform");
      assert.match(page.url(), /admin\/users\?tab=customers/);
      await shot("accounts");
      assert.equal(await page.locator(".directory-table .el-table__row").count(), 5);
      await page.getByText("EN", { exact: true }).first().click();
      await wait();
      await shot("en");
      assert.match(await tabs.innerText(), /Role permissions/);
      await page.setViewportSize({ width: 390, height: 844 });
      await wait();
      await shot("mobile");
      assert.ok(
        await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth),
      );
      console.log(
        "mobile",
        await page.evaluate(() => [
          document.documentElement.scrollWidth,
          document.documentElement.clientWidth,
          document.querySelector(".management-tabs")?.scrollWidth,
        ]),
      );
    } else {
      assert.equal(
        await page
          .locator('.management-tabs a[href^="/admin/"], [data-group="business"] a[href^="/admin/"]')
          .count(),
        0,
      );
      assert.equal(await page.locator(".profile-account-link").count(), 0);
      if (role === "BUSINESS") {
        await switchTo("/customers/agents");
        assert.equal(await page.locator(".agent-account-link").count(), 0);
        assert.ok((await page.locator('[data-module="agents"] .table-action-buttons').count()) > 0);
        await switchTo("/customers/handover", opened);
      } else assert.equal(await tabs.count(), 0);
      await go("/admin/users");
      assert.equal(await page.locator(".directory-table").count(), 0);
      assert.deepEqual(
        requests.filter(
          (p) =>
            p.includes("/admin/employees") ||
            p.includes("/admin/platform-info") ||
            p.includes("/oidc/manage/users"),
        ),
        [],
      );
    }
    assert.deepEqual(errors, []);
    console.log("PASS", role);
  } catch (e) {
    console.error(
      role,
      e.message.slice(0, 260),
      page.url(),
      errors,
      requests.slice(-8),
      (await page.locator("body").innerText()).slice(0, 320),
    );
    await shot("error");
    process.exitCode = 1;
  } finally {
    await ctx.close();
  }
}
(async () => {
  const b = await chromium.launch({
    channel: "chrome",
    headless: true,
    args: ["--no-proxy-server", "--disable-background-networking"],
  });
  try {
    await Promise.all(["ADMIN", "BUSINESS", "OVERSEA_AGENT"].map((role) => check(b, role)));
  } finally {
    await b.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
