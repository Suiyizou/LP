// Read-only, loopback-only preview of the real workspace build. No forwarding.
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { resolve, sep, extname } from "node:path";
import { fileURLToPath } from "node:url";
import { samples } from "./examples.mjs";
import { shipmentMilestones } from "../../src/features/shipments/ocean/shipment-milestones.mjs";
import { progressLabels } from "../../src/features/shipments/ocean/shipment-progress.mjs";

const root = fileURLToPath(new URL("../../dist-ocean-ui", import.meta.url));
const port = Number(process.env.OCEAN_PREVIEW_PORT || 43187);
const user = { id:1, username:"ocean.local", displayName:"本地回放", role:"ADMIN", status:"ACTIVE" };
const permissions = ["schedules","forecast","tracking","packing","rail","business","booking"];
const fixtures = samples();
const rows = [...fixtures.replay, ...fixtures.simulated].map((snapshot,i) => {
  const carrier = snapshot.provider.code.toUpperCase().replace("YANG MING","YML");
  const simulated = i >= fixtures.replay.length;
  snapshot.provider.code = simulated ? "DEMO" : carrier;
  snapshot.tracking.carrier = simulated ? "DEMO" : carrier;
  const referenceNo = snapshot.tracking.number;
  const stage = shipmentMilestones(snapshot).stage;
  return {shipmentId:referenceNo, referenceNo, carrier: simulated ? "DEMO" : carrier,
    referenceType:"BILLOFLADING", publicationStatus:"PUBLISHED", dataAvailable:true, snapshot,
    lastTrackedAt:snapshot.fetchedAt,trackingStatus:progressLabels("zh")[stage],
    containerNumber:snapshot.containers?.[0]?.number, boundCustomers:[], simulated};
});
const real = rows.filter(row => !row.simulated);
const mimes = {".js":"text/javascript",".mjs":"text/javascript",".css":"text/css",".svg":"image/svg+xml",
  ".woff2":"font/woff2",".woff":"font/woff",".html":"text/html",".json":"application/json",".ico":"image/x-icon",
  ".png":"image/png",".webp":"image/webp",".jpg":"image/jpeg",".webmanifest":"application/manifest+json"};
const server = createServer(async (req,res) => {
  function reply(status,body,type = "application/json") {
    res.writeHead(status,{"Content-Type":type,"Cache-Control":"no-store","X-Frame-Options":"DENY",
      "X-Content-Type-Options":"nosniff","Content-Security-Policy":"default-src 'self'; connect-src 'self'; img-src 'self' data: blob:; style-src 'self' 'unsafe-inline'; font-src 'self' data:; frame-src 'none'; object-src 'none'; base-uri 'none'; form-action 'self'"});
    res.end(type === "application/json" && !Buffer.isBuffer(body) ? JSON.stringify(body) : body);
  }
  try {
    if (!["127.0.0.1:"+port,"localhost:"+port].includes(req.headers.host)) return reply(400,{});
    const p = new URL(req.url,"http://127.0.0.1").pathname.replace(/^\/oidc\/api\//,"/api/");
    if (p === "/api/public/shipments/track" && req.method === "POST") {
      let body = "";
      for await (const chunk of req) {
        body += chunk;
        if (body.length > 8192) return reply(413,{});
      }
      const {carrier,number} = JSON.parse(body);
      const row = real.find(item => item.carrier === carrier && item.referenceNo === String(number).trim().toUpperCase());
      return row ? reply(200,{shipmentId:row.shipmentId,snapshot:row.snapshot,cached:true}) : reply(404,{message:"本地仅回放 6 票脱敏记录。请从总览选择，或选择 Yang Ming 并输入 DEMO0001。"});
    }
    if (req.method !== "GET") return reply(405,{message:"本地预览只读"});
    if (p === "/oidc/session") return reply(200,{kind:"internal",version:"local-preview",subject:"internal:1",
      role:"admin",permissions,session:{token:"local-preview",expiresAt:new Date(Date.now()+3600000).toISOString(),user}});
    if (p === "/api/auth/me") return reply(200,user);
    if (p === "/api/business/shipments") return reply(200,{items:real,total:real.length,page:1,pageSize:20,refreshIssueTotal:0});
    if (p.startsWith("/api/business/shipments/")) {
      const row = rows.find(row => p === "/api/business/shipments/"+row.shipmentId);
      if (row) return reply(200,row);
    }
    if (p.startsWith("/api/") || p.startsWith("/oidc/")) return reply(200,{items:[],total:0});
    if (p === "/") { res.writeHead(302,{Location:"/workspace/tracking/overview"});res.end();return; }
    const file = extname(p) ? resolve(root,"."+decodeURIComponent(p)) : resolve(root,"index.html");
    if (!file.startsWith(root+sep) || !Object.hasOwn(mimes,extname(file))) return reply(404,{});
    reply(200,await readFile(file),mimes[extname(file)]);
  } catch { reply(404,{}); }
});
server.listen(port,"127.0.0.1",() => console.log("http://127.0.0.1:"+port+"/workspace/tracking/overview"));
