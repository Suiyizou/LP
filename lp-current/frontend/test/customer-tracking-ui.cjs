// Run from the frontend directory. All requests are fulfilled locally by Playwright.
const { chromium } = require("playwright");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const root = "https://local-lp.invalid";
const dist = path.resolve(process.argv[2] || "dist");
const out = path.resolve(process.argv[3] || "../customer-screens");
const version = "local-customer-qa";
const company = {
  id: "local-org", username: "customer",
  displayName: "示例设备有限公司", partyRole: "SHIPPER", status: "ACTIVE"
};
const shipments = [{
  shipmentId: "assigned-17", carrier: "COSCO", referenceNo: "LP-DEMO-0127",
  trackingStatus: "运输中", dataAvailable: true, lastTrackedAt: "2026-12-17T01:00:00Z",
  publicationStatus: "PUBLISHED", note: "PRIVATE_NOTE", clientPoNumber: "PO-001",
  snapshot: {
    summary: {
      origin: { name: "上海" }, destination: { name: "汉堡" },
      latestEvent: { name: "已离港", location: "上海", occurredAt: "2026-12-16 14:40" }
    },
    keyTimes: { estimatedFinalArrival: { time: "2027-01-18 08:00" } },
    routingLegs: [{ vessel: "DEMO STAR", voyage: "409W" }],
    containers: [{ number: "DEMO001" }, { number: "DEMO002" }],
    route: [{ actualTime: "2026-12-16 12:40", event: "装船", city: "上海" }],
    transportStatuses: [{ eventName: "进港", actualTime: "2026-12-15 16:30", eventLocation: "上海" }],
    sourceDetails: { fields: [{ key: "PRIVATE_SOURCE" }] }
  }
},{
  shipmentId: "assigned-18", carrier: "ONE", referenceNo: "LP-DEMO-0128",
  trackingStatus: "待更新", publicationStatus: "PUBLISHED", dataAvailable: false
}];
async function check() {
  assert(fs.existsSync(path.join(dist, "index.html")));
  fs.mkdirSync(out, { recursive: true });
  const browser=await chromium.launch({channel:"chrome", headless:true,
    args:["--disable-background-networking","--host-resolver-rules=MAP * ~NOTFOUND"]});
  try {
    const ctx=await browser.newContext({serviceWorkers:"block",locale:"zh-CN",viewport:{width:1440,height:900}});
    ctx.setDefaultTimeout(12500);
    const problems = [];
    const calls = [];
    let permissions=["business","booking"];
    await ctx.route("**/*", route => {
      const req=route.request(),url=new URL(req.url());
      if(url.origin!==root)return route.abort();
      if(url.pathname==="/oidc/session")return route.fulfill({json:{
        kind:"customer", version, subject:"customer:local-org", role:"customer",
        bookingEnabled:permissions.includes("booking"), permissions,
        session:{token:version,expiresAt:new Date(Date.now()+360000).toISOString(),customer:company}
      }});
      if(url.pathname.startsWith("/oidc/api/")){
        calls.push(url.pathname);
        if (url.pathname!=="/oidc/api/customer/shipments" || req.method()!=="GET" ||
          req.headers()["x-lp-view"]!==version || url.searchParams.has("customerId") ||
          !permissions.includes("business")) problems.push("unexpected API: "+url.pathname);
        return route.fulfill({json:{items:shipments,total:2,page:1,pageSize:20,allTotal:2,unfinishedTotal:2}});
      }
      const asset=req.isNavigationRequest()?"index.html":url.pathname.slice(1);
      const file=path.resolve(dist,asset);
      if(file.startsWith(dist+path.sep)&&fs.existsSync(file)&&fs.statSync(file).isFile())
        return route.fulfill({path:file});
      return route.fulfill({status:404,body:""});
    });
    const p=await ctx.newPage();
    p.on("pageerror",e=>problems.push(e.message));
    await p.goto(root+"/customer-workspace/shipments");
    await p.locator(".table-scroll").waitFor();
    assert.equal(await p.locator(".lp-booking").innerText(),"订舱查价 ↗");
    assert.equal(await p.locator(".lp-booking").getAttribute("href"),"/oidc/booking");
    const count=calls.length;
    await p.locator(".customer-tracking-nav").click();
    await p.locator(".journey").first().waitFor();
    await p.locator("h1",{hasText:"货物追踪"}).waitFor();
    assert.equal(new URL(p.url()).searchParams.get("tab"),"tracking");
    assert.equal(await p.locator(".journey").count(),2);
    await p.locator(".journey summary").first().click();
    await p.getByText("DEMO STAR / 409W",{exact:true}).waitFor();
    assert.equal(await p.locator(".journey li").count(),3);
    assert.equal(await p.locator("body").innerText().then(x=>x.includes("PRIVATE_")),false);
    assert.equal(calls.length,count);
    await p.evaluate(() => document.fonts.ready);
    await p.screenshot({path:path.join(out,"customer-tracking.png"),fullPage:true,animations:"disabled"});
    await p.setViewportSize({width:390,height:844});
    await p.screenshot({path:path.join(out,"customer-tracking-mobile.png"),fullPage:true,animations:"disabled"});
    assert(await p.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth));
    await p.locator("nav button",{hasText:"我的票单"}).click();
    await p.locator(".table-scroll").waitFor();
    await p.locator("h1",{hasText:"我的票单"}).waitFor();
    assert.equal(new URL(p.url()).searchParams.has("tab"),false);
    permissions=["booking"];
    const before=calls.length;
    await p.goto(root+"/customer-workspace/shipments?tab=tracking");
    await p.locator(".lp-customer-limited").waitFor();
    assert.equal(await p.locator(".customer-tracking-nav,.journey,.table-scroll").count(),0);
    assert.equal(calls.length,before);
    permissions=["business"];
    await p.goto(root+"/customer-workspace/shipments?tab=tracking");
    await p.locator(".journey").first().waitFor();
    assert.equal(await p.locator('a[href="/oidc/booking"]').count(),0);
    assert.deepEqual(problems,[]);
    console.log("PASS customer tracking / booking-only / business-only / mobile / no staff API");
  } finally {await browser.close()}
}
check().catch(e=>{console.error(e);process.exitCode=1});
