# LogisticsPlus 数字孪生模块（独立模块）

```
twin-module/
├─ index.html                  航线孪生（票单 · 球面航线 · POR/FPOL/中转/LPOD/FND 节点链）
├─ packing.html                装箱孪生（WebGL / three.js 实时 3D · 最新装箱算法实算）
├─ packing-canvas2d.html       旧版 Canvas2D 渲染（备用，数据同源）
├─ lib/three.min.js            three.js r160（本地，页面离线可用）
├─ blender/                    Blender 渲染与成片
│   ├─ packing-twin-webgl.mp4         装箱孪生 WebGL 逐帧渲染成片（1920×1080@30，14.5s）
│   ├─ packing_blender_full.png       Blender 满载静帧（新方案 96 件，1920×1080）
│   ├─ packing-blender-loading.mp4    Blender 装载动画（新方案 96 件，147 帧@12fps，1280×720）
│   └─ container_loaded.glb           Blender 场景 GLB（121 节点：96 货 + 箱体）
└─ pipeline/                   数据 / 渲染管线
    ├─ pack-real.mjs            在 Node 里跑项目最新装箱算法 → realdata/pack-result.json
    ├─ export-plan.mjs          取某箱型评估转成 pack-plan.json（米制坐标）
    ├─ pack-plan.json           当前嵌入 packing.html 的方案
    ├─ render-packing-video.mjs 方案 → 视频（无头 Chrome 逐帧 + ffmpeg → MP4）
    └─ build_container.py       Blender 4.2 脚本（场景 / 静帧 / 动画 / GLB / .blend）
```

## 页面能力（2026-12-29 升级）

### 航线孪生 index.html
- **节点作业看板**：每个节点一张卡 —— 港口名 + UN/LOCODE（`PORTS_CODE` 字典，约 80 个常见港）+ 角色徽标（收货地/发货港/中转港/卸货港/最终目的地）+ 状态灯（已完成 / 进行中 / 延误（红闪）/ 预计）+ 计划/实绩两列时间（装货港 ETD|ATD、卸货港 ETA|ATA）+ 航段船名航次。
- **箱级**：`snapshot.containers[]` 解析为 `boxes[]`（箱号/箱型/currentLocation/latestEvent/latestEventTime）；演示数据每票 1–3 只箱；真实数据缺箱号时退化为 `箱型 × n` 占位（不假造箱号）。选中票单 → 档案卡内「本票箱列表」→ 点箱弹**箱卡**（箱号、箱型、订舱号、提单号、客户代码、PO、Job No.、船名航次、当前节点、最新事件、ETA/ATA），球面该箱所在节点出琥珀色箱标记 + 节点看板高亮。
- **票单视角 / 箱视角**：HUD 切换；箱视角右侧列表换成全部箱（25 箱：箱号·箱型·所属票单·客户·状态色·最新事件时间），点箱直达票单 + 箱卡。URL：`?view=box`、`?box=<索引>`。
- 箱的"当前节点"按箱 location 匹配，匹配不到回退到票单当前节点。

### 装箱孪生 packing.html
- **＋ 新方案（识别货物 → 算法 → 3D）**：HUD 按钮打开面板，粘贴识别结果 JSON（`[{name,lengthCm,widthCm,heightCm,quantity,weightKg,type:"pallet"|"normal"|"nonstack"}]`）→ 选箱型（40HQ/40GP/20GP/20HQ/45HQ，候选 5 种，内嵌项目 `defaultContainers` 数值）→「载入示例」(3 类货 50 件) /「计算并可视化」→ 动态 `import()` 项目的 `packingWorker.js`（地址取 `?worker=<url>` 或 `window.__WORKER_URL`）→ `calculate(request)`（请求形状同项目 run-suite：utilizationPercent 90 / globalGapCm 1 / supportRatioPercent 80 / nonStackSupportRatioPercent 98.5 / accessSettings{doorEnd:'max'} / optimizationGoal 'overall' / searchMode 'standard'）→ `TwinPacking.load(result,{containerId})` 换方案。失败给中文提示；⚠ 5 箱型同步计算约 60s（主线程会卡，状态行先显示"计算中…"）；需 http 访问 + 算法服务带 CORS 头（file:// 下 `./packingWorker.js` 不可用）。
- **点货即查**：raycast `InstancedMesh` → 高亮框 + 货物卡（名称、尺寸 w×h×d、重量、装载顺序第 k/N 件、第 n 层/共 m 层、距箱门 x.xx m）。API：`TwinPacking.pick(x,y)`、`__pickTest(idOrIndex)`、`TwinPacking.itemScreenPos(i)`、`clearPick()`。
- **装载顺序**：底部进度条显示「当前正在装入：#k 货物名」。
- 修复：`normalizePlan` 的 worker 原始结果分支 y/z 轴写反（现与 pack-plan 映射一致）；`applyPlan` 透传 `opts.containerId`。

## 装箱孪生的数据：最新装箱算法实算

- **算法来源**：`ThirtyPartyShippmentTracking/tmp/lp-bind-release/frontend/src/workers/packingWorker.js`
  （2026-12-29 海运自动调载版，含 `seaRebalance.js` / `fleetSearch.js` / `mixedStackSearch.js` / `rowSplit.js` / `longPanelPacking.js`）。
  ⚠ 仓库工作区 `frontend/src/workers/packingWorker.js` 是 12-16 的旧版；最新代码在 `tmp/lp-bind-release/frontend/src`（或把 `output/LP-海运自动调载-20261229/packing-only.patch` 合入）。
- `pipeline/pack-real.mjs` 直接 `import` 该 `packingWorker.js`，用与项目 `run-suite.mjs` 相同的请求形状调用 `calculate()`：
  用例 `gp20x2-full-96`（长箱 117×77×119 cm ×24、短箱 58×77×119 cm ×72，各 30 kg；候选 20GP/20HQ/40GP/40HQ/45HQ；可用率 90%、间隙 1 cm、optimizationGoal overall）。
- 结果与项目 `new-suite-results.json` 一致：`20gp×2 96.28%` 最优；**取 40HQ 评估：1 箱、96 件全部落位、占用率 83.82%、2,880 kg、偏载 green（重心 601.6 / 117.5 cm，偏载 ≈ 0）**。
- `export-plan.mjs 40hq` 把 `placed[]` 的 `physicalX/Y/Z…Cm` 转成米制（x 沿箱长、y 沿箱宽、z 向上），原样嵌入 `packing.html` 的 `DEFAULT_PLAN`。

重跑：
```bash
node pipeline/pack-real.mjs gp20x2-full-96   # 需本机有项目目录；约 1–3 秒
node pipeline/export-plan.mjs 40hq           # 写 realdata/pack-plan.json；把它替换进 packing.html 的 DEFAULT_PLAN
```

## 画质：WebGL（three.js r160）替换 Canvas2D

- `WebGLRenderer` + `ACESFilmic` 色调映射 + `PCFSoft` 阴影（2048 阴影贴图）+ PMREM 程序化环境反射（PBR）+ 半球光/主光/轮廓光。
- 96 件货物 = 每类货一个 `InstancedMesh`（1 个 draw call / 类，整场景 ~27 draw calls、~1.4k 三角形），逐实例色差、纸箱接缝纹理；每帧只改实例矩阵（入箱动画）。
- 集装箱：钢地板、半透明玻璃壁、青色霓虹棱边（箱门棱边高亮）、舞台金属地面 + 网格。
- 交互：拖拽旋转 / 滚轮缩放 / 双击复位；空闲自动小幅摆动；`?capture=1&t=秒` 冻结时间（逐帧渲染用）。
- three.js 放在 `lib/three.min.js`（与页面同目录即可，`file://` 打开也有效）；若缺失会尝试 CDN 兜底。
- 性能：InstancedMesh + 低面数几何；1080p 下每帧 <1 ms 的实例矩阵更新。

## 接入装箱模块：给一个方案 → 推一个孪生视频

三条路，任选：

1. **页面内 API**（推荐嵌入自己页面时用）：
   ```js
   // input 可以是 packingWorker.calculate() 的原始返回值（含 evaluations[]），也可以是 pack-plan.json 结构
   window.TwinPacking.load(workerResult, { containerId: '40hq' });   // 立刻换成该方案
   window.TwinPacking.load(planJson);
   window.TwinPacking.record();          // 页面内录一段 14.5s webm（MediaRecorder，画布直录）
   ```
2. **URL 参数**：`packing.html?plan=plan.json`（http(s) 下生效；`plan.json` 同上两种结构）；其它参数 `?capture=1&t=5.5` 冻结帧、`?pick=40hq` 选评估箱型。
3. **命令行出片（MP4）**：
   ```bash
   node pipeline/render-packing-video.mjs --plan my-plan.json --pick 40hq --out out/packing.mp4
   # 或省略 --plan 直接用页面内嵌方案
   ```
   无头 Chrome 跑 `packing.html?capture=1`，对 `window.__setTime(t)` 逐帧截图（30 fps × 14.5 s），ffmpeg 编 H.264。依赖：本机 Chrome、ffmpeg（`FFMPEG` 环境变量或 `@ffmpeg-installer/win32-x64/ffmpeg.exe` 或 PATH）。本次产出：`blender/packing-twin-webgl.mp4`。

页面按钮：`● 录装箱视频`（浏览器内直出 webm）、`Blender 渲染图 ↗`。

## 航线孪生（index.html）数据来源

- 已登录（同源 `localStorage["cargo-planner-auth-token"]`）→ `GET /api/business/shipments?page=1&pageSize=100`（`X-Auth-Token`），每 90 s 刷新；未登录/失败/`?demo=1` → 内置 15 票演示数据（25 箱）。
- 参数：`?demo=1`、`?sel=订舱号`、`?view=box`、`?box=<索引>`、`?api=http://127.0.0.1:8080/api`、`?capture=1&t=3`。
- 真实接口尚未在本机联调（Docker/MySQL 未起、无登录态）。

## 嵌入

`<iframe src="/twin/" style="width:100%;height:100vh;border:0"></iframe>`（航线）；`/twin/packing.html`（装箱）。已同步到 `frontend/public/twin/`。
