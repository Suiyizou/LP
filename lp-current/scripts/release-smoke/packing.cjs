const { chromium } = require("playwright");
const fs = require("node:fs"),
  path = require("node:path"),
  assert = require("node:assert/strict");
const { dist, output } = require("./workspace.cjs");
const base = "http://127.0.0.1:39182";
const mime = {
  ".js": "text/javascript",
  ".svg": "image/svg+xml",
  ".css": "text/css",
  ".woff2": "font/woff2",
  ".html": "text/html",
  ".png": "image/png",
};
const user = { id: 8, username: "demo", displayName: "LP Demo", role: "ADMIN", status: "ACTIVE" };
const version = "V".repeat(43),
  grants = ["packing", "rail", "tracking", "business", "schedules", "forecast", "booking"];
const sample = require("./sample.json");
const lists = fs
  .readFileSync(path.resolve(__dirname, "../../frontend/test/fixtures/packing-100-info-v1.jsonl"), "utf8")
  .trim()
  .split("\n")
  .map((row) => JSON.parse(row));
const suite = ["DEMO", "L035", "L051", "L030", "L013", "L097", "update", "tracking", "xlsx", "import", "image"];
const requested = process.argv.slice(2);
for (const id of requested)
  assert.ok(
    suite.includes(id) || id === "perf" || lists.some((item) => item.id === id),
    "Unknown sample " + id,
  );
const colors = [
  "#19877f",
  "#376eb1",
  "#9363cd",
  "#dc8a3a",
  "#38749a",
  "#bf566b",
  "#419889",
  "#6851a2",
  "#6285b0",
  "#409fbc",
  "#936a48",
  "#409962",
];
async function run() {
  const browser = await chromium.launch({
    channel: "chrome",
    headless: true,
    args: ["--no-proxy-server", "--disable-background-networking", "--enable-unsafe-swiftshader"],
  });
  try {
    for (const id of requested.length ? requested : suite) {
      const ctx = await browser.newContext({ viewport: { width: 1580, height: 976 }, locale: "zh-CN" });
      const page = await ctx.newPage();
      page.setDefaultTimeout(18000);
      const shot = async (tag) => page.screenshot({ path: path.join(output, id + "-" + tag + ".png") });
      const body = async () => (await page.locator("body").innerText()).replace(/\s+/g, " ");
      const errors = [];
      page.on("pageerror", (e) => errors.push(e.message));
      page.on("console", (m) => {
        if (m.type() === "error" || m.text().includes("preview unavailable"))
          console.log(m.text().slice(0, 150));
      });
      const test = lists.find((r) => r.id === id) || sample;
      const state = {
        cargos: (["import", "xlsx", "image"].includes(id) ? [] : test.cargos).map((c, i) => ({
          ...c,
          loadRequirement: "required",
          color: colors[i % colors.length],
        })),
        priorityContainerIds: ["20gp", "20hq", "40gp", "40hq", "45hq"],
        globalGapCm: 1,
        optimizationGoal: "smart",
        searchMode: "standard",
      };
      await page.addInitScript((o) => {
        localStorage.setItem("cargo-planner-vue-state:sso:internal:internal%3A8", JSON.stringify(o));
        window.stats = { frames: [], calls: 0 };
        const gl = WebGL2RenderingContext.prototype;
        for (const k of ["drawArrays", "drawElements", "drawElementsInstanced", "drawArraysInstanced"]) {
          const draw = gl[k];
          gl[k] = function (...args) {
            window.stats.calls++;
            return draw.apply(this, args);
          };
        }
        function tick(t) {
          if (window.stats.calls) window.stats.frames.push([t, window.stats.calls]);
          window.stats.calls = 0;
          requestAnimationFrame(tick);
        }
        requestAnimationFrame(tick);
      }, state);
      await ctx.route("**/*", async (route) => {
        const u = new URL(route.request().url());
        if (u.origin !== base) return route.abort();
        const p = decodeURIComponent(u.pathname),
          send = (json) => route.fulfill({ json });
        if (p === "/oidc/session")
          return send({
            version,
            kind: "internal",
            subject: "internal:8",
            role: "admin",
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
        if (p.endsWith("/auth/menu-permissions"))
          return send({ revision: 1, subject: "internal:8", permissions: grants });
        if (p.endsWith("/shipments/refresh-all") || p.endsWith("/shipment-batch-tasks/test-run")) {
          return send({
            taskId: "test-run",
            mode: "REFRESH_ALL",
            status: "RUNNING",
            processed: 3,
            total: 5,
            succeeded: 2,
            failed: 1,
            pending: 2,
            items: ["SUCCEEDED", "SUCCEEDED", "RUNNING", "PENDING", "FAILED"].map((status, i) => ({
              id: i + 1,
              shipmentId: i + 1,
              displayNumber: "DEMO-SEA-0" + (i + 1),
              carrier: "COSCO",
              status,
              mainStatus: status,
              mainDataChanged: i === 1,
              mainSource: i < 2 ? "LIVE" : "",
              mainChannel: i < 2 ? "LOCAL_CHROME" : "",
              errorCode: i === 4 ? "TIMEOUT" : "",
              error: i === 4 ? "测试请求超时" : "",
              subtasks: [],
            })),
          });
        }
        if (p.startsWith("/api/") || p.startsWith("/oidc/"))
          return send({ items: [], total: 0, page: 0, pageSize: 20 });
        const f = path.join(
          dist,
          p.startsWith("/assets/") || p.startsWith("/brand/") || p.startsWith("/fonts/") ? p : "index.html",
        );
        if (!f.startsWith(dist + path.sep) || !fs.existsSync(f))
          return route.fulfill({ status: 404, body: "" });
        return route.fulfill({ path: f, contentType: mime[path.extname(f)] || "application/octet-stream" });
      });
      try {
        const go = async (p) => {
          await page.goto(base + p);
          await page.waitForTimeout(880);
        };
        if (id === "update") {
          await go("/customers/shipments");
          const trigger = page.getByRole("button", { name: "一键更新" });
          await trigger.click();
          await page.locator(".batch-track-error-details").first().waitFor();
          await page.waitForTimeout(450);
          console.log("tracking status", (await body()).slice(-400));
          await shot("status");
          assert.equal(await page.locator(".batch-track-error-details").count(), 1);
          assert.match(await body(), /无变化/);
          assert.doesNotMatch(await body(), /RUNNING|LOCAL_CHROME/);
        } else if (["import", "xlsx", "image"].includes(id)) {
          await go("/smart-import/excel");
          await page.locator(".unified-smart-import textarea").first().waitFor();
          const excel = id === "xlsx";
          const name = id === "image" ? "import-list.png" : excel ? "equipment.xlsx" : "equipment.csv";
          const data =
            id === "image"
              ? (await page.screenshot()).toString("base64")
              : fs.readFileSync(path.join(__dirname, name), "base64");
          const dt = await page.evaluateHandle(
            ([b64, filename]) => {
              const d = new DataTransfer();
              d.items.add(
                new File([Uint8Array.from(atob(b64), (c) => c.charCodeAt(0))], filename, {
                  type: filename.endsWith("csv")
                    ? "text/csv"
                    : filename.endsWith("png")
                      ? "image/png"
                      : "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
                }),
              );
              return d;
            },
            [data, name],
          );
          const box = page.locator(".unified-smart-import textarea").first();
          await box.dispatchEvent("dragover", { dataTransfer: dt });
          await page.locator(".import-drop-overlay").waitFor();
          await shot("drag");
          await box.dispatchEvent("drop", { dataTransfer: dt });
          await page.waitForTimeout(1600);
          await shot("list");
          console.log(id, (await body()).slice(225, 480));
          if (id === "image") {
            assert.equal(await page.locator(".import-filename").innerText(), name);
          } else {
            const add = page.getByRole("button", { name: /导入 12 类 \/ 94 件货物/ });
            await add.click();
            await page.waitForTimeout(800);
            await shot("imported");
            console.log("cargo", (await body()).slice(150, 430));
            await page.locator("button").filter({ hasText: "计算方案" }).first().click();
            await page.locator("#loading-access-sea").waitFor({ state: "visible", timeout: 30000 });
            await page.waitForTimeout(550);
            const result = await body();
            console.log("result", result.split("合规方案").at(-1).slice(0, 85));
            assert.match(result, /46\.49%/);
          }
        } else if (id === "tracking") {
          for (const [name, p] of [
            ["create", "/customers/shipments/new"],
            ["manage", "/workspace/tracking/task-management"],
          ]) {
            await go(p);
            await page.waitForTimeout(850);
            console.log(name, (await body()).slice(0, 230));
            assert.match(await body(), name === "create" ? /Tracking任务/ : /任务详情/);
            await shot(name);
          }
        } else {
          await go("/planner/cargos");
          const calc = page.locator("button").filter({ hasText: "计算方案" }).first();
          await calc.waitFor();
          await calc.click();
          await page.waitForFunction(
            () =>
              /合规方案\s*\d+/.test(document.body.innerText) &&
              !/正在搜索与校验装箱方案|正在计算|正在等待装箱结果|已计算\s*\d+\s*分/.test(
                document.body.innerText,
              ),
            null,
            { timeout: 60000 },
          );
          await page.waitForTimeout(800);
          console.log(id, (await body()).split("合规方案").at(-1).slice(0, 245));
          await shot("plan");
          if (id === "L097") assert.match(await body(), /货量较小/);
          if (id === "DEMO") assert.match(await body(), /46\.49%/);
          if (id === "DEMO" || id === "perf") {
            const upper = page.locator("canvas").first();
            await upper.evaluate((el) => el.scrollIntoView({ block: "center" }));
            await page.waitForTimeout(400);
            await shot("upper");
            if (id === "perf") {
              const m = await page.evaluate(async () => {
                window.stats.frames = [];
                await new Promise((r) => setTimeout(r, 3400));
                let a = window.stats.frames;
                return [
                  a.length,
                  (a.at(-1)[0] - a[0][0]) / (a.length - 1),
                  a.map((x) => x[1]).sort((a, b) => a - b)[Math.floor(a.length / 2)],
                ];
              });
              console.log("frames/ms/drawcalls", m);
            } else {
              const panel = page.locator("#loading-access-sea");
              await panel.evaluate((e) => e.scrollIntoView({ block: "center" }));
              await page.waitForTimeout(650);
              await shot("before");
              const play = page.locator("[data-bay-play]");
              await play.waitFor();
              const range = panel.locator('input[type="range"]');
              await range.evaluate((e) => {
                e.value = 57;
                e.dispatchEvent(new Event("input", { bubbles: true }));
              });
              await play.click();
              await page.waitForTimeout(670);
              await play.click();
              await page.waitForTimeout(260);
              await shot("animation");
              console.log("counter", await page.locator("[data-bay-count]").innerText());
              await page.locator("[data-bay-view]").click();
              await panel.locator(".access-map").waitFor();
              await page.locator("[data-bay-view]").click();
              await play.waitFor();
              await page.locator("[data-open-packing-twin]").first().click();
              await page.waitForTimeout(1450);
              await page.getByText("装箱数字孪生", { exact: false }).first().waitFor();
              await shot("twin");
            }
          }
          if (id === "L035") {
            const panel = page.locator("#loading-access-sea");
            await panel.evaluate((el) => el.scrollIntoView({ block: "center" }));
            await page.locator("[data-bay-play]").waitFor();
            await page.locator("[data-bay-play]").click();
            await page.waitForTimeout(500);
            await page.locator(".visual-box-switch button").last().click();
            await page.waitForTimeout(850);
            await panel.evaluate((el) => el.scrollIntoView({ block: "center" }));
            await page.waitForTimeout(480);
            await shot("second");
            assert.match(await page.locator("[data-bay-count]").innerText(), /0 \/ /);
            console.log("second box", await page.locator("[data-bay-count]").innerText());
            await page.getByText("EN", { exact: true }).first().click();
            await page.waitForTimeout(750);
            await shot("english");
            console.log(
              "english",
              (await body()).slice(0, 208),
              await page.locator("[data-bay-count]").innerText(),
            );
            assert.match(await page.locator("[data-bay-count]").innerText(), /Placed/);
          }
          if (id === "L051") {
            await page
              .locator(".planner-rack-alternative button")
              .filter({ hasText: "加入特种柜比较" })
              .first()
              .click();
            await page.waitForTimeout(1000);
            if (await page.locator("button").filter({ hasText: "重新计算" }).last().isVisible())
              await page.locator("button").filter({ hasText: "重新计算" }).last().click();
            await page.waitForTimeout(1800);
            console.log("FR", (await body()).split("合规方案").at(-1).slice(0, 154));
            assert.match(await body(), /26\.19%/);
            await shot("rack");
          }
          if (id === "L013") {
            await page.getByRole("button", { name: "补充参考运价" }).click();
            await page.waitForTimeout(520);
            await shot("rate");
            console.log("price-dialog", (await body()).slice(-150));
          }
          if (["L030", "L033"].includes(id)) {
            await page
              .locator(".planner-rack-alternative button")
              .filter({ hasText: "查看备选方案" })
              .first()
              .click();
            await page.waitForTimeout(650);
            assert.match(await body(), /返回首选方案/);
            await shot("alternative");
            console.log("picked", (await body()).split("合规方案").at(-1).slice(0, 92));
          }
        }
        assert.deepEqual(errors, []);
      } catch (e) {
        console.error(id, e.message.slice(0, 300), errors, (await body()).slice(0, 186));
        await shot("error");
        process.exitCode = 1;
      }
      await ctx.close();
    }
  } finally {
    await browser.close();
  }
}
run().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
