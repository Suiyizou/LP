# LP 正式工作区 · 20261231-info-v1

这份源码对应 2026 年 12 月 31 日上线的业务工作区。请从本目录开始。上层同名工程属于历史版本。装箱维护先阅读 [开发日志](docs/packing/CHANGELOG.md) 和 [回归检查手册](docs/packing/REVIEW.md)。

| 目录 | 内容 |
| --- | --- |
| [frontend/src/features/twin](frontend/src/features/twin) | 航线与装箱数字孪生。复用已登录账号的票单、当前柜、装箱坐标和进箱步骤 |
| [frontend/src/workers](frontend/src/workers) | 装箱计算、低层排布、分柜和候选比较 |
| [frontend/src/features/lpAssistant](frontend/src/features/lpAssistant) | BETA 工具调用、会话历史、权限重查和追问 |
| [backend-v3](backend-v3) | Java 17 主系统、助手权限与业务接口、数据库迁移、测试 |
| [release](release) | 发布清单、入口及沿用的船期页面和样式、逐文件校验脚本 |
| [../twin-module](../twin-module) | 离线算例、视频导出及 Blender 管线 |
| center、scripts、tracking-service/public | 身份服务源码、检查脚本、兼容测试资源 |

## Web 版复现

在本目录用 PowerShell 执行。验收环境为 Windows、Node 24.9、npm 11.6、Java 17、Maven 3.9。构建 Web 版时可跳过桌面安装包下载。

~~~powershell
Set-Location frontend
$env:ELECTRON_SKIP_BINARY_DOWNLOAD = '1'
npm ci
$env:VITE_BOOKING_PLATFORM_URL = 'https://booking.logisticspluscn.com/login'
npm run build:local-queue
npm run test:features
npm run typecheck
Set-Location ..
node release/verify.mjs --assemble
~~~

校验器先检查源码、锁文件及 PDF.js 资源，再比对 Vite 入口和生产入口。线上保留了先前的船期页面，构建后需按清单叠加 release/overlay 的三个文件。--assemble 仅在本地新建 output/20261231-info-v1，不覆盖已有输出。不加参数只读校验。更新源码后旧清单会报差异，应对照下一次实际发布重新生成。

~~~powershell
Set-Location backend-v3
mvn test
Set-Location ..
node release/verify.mjs --backend
~~~

后端校验覆盖 437 个编译文件及资源，不同 JDK 或构建工具可能引起字节差异。这里的 docker-compose.yml 为脱敏测试输入。生产凭据、客户数据、采集服务运行环境和独立首页、指引站点没有纳入这次工作区发布。

## 装箱回归

在 frontend 执行以下检查。新增的 14 组输入独立声明件数、柜数或不可装原因，覆盖重货、超长、禁压、小数尺寸、双柜等。每组跑原序、倒序、固定种子乱序，并故意破坏合格结果，验证检查器能识别碰撞、悬空、重复和丢件等 12 类问题。

~~~sh
npm run test:packing
npm run test:access
npm run test:packing-migrated
node scripts/check-packing-acceptance-matrix.mjs
~~~

[复查手册](docs/packing/REVIEW.md)列出日常检查、492 次历史对照、100 组本版回放和[浏览器验收](scripts/release-smoke)的运行方式。复跑本版 100 组清单可在 frontend 执行 `node scripts/replay-packing-100.mjs`。脚本会将报告写入新的 output/packing-history 子目录，不会更新历史预期。

## 轻载干柜与数字孪生

在仓库根目录运行以下命令，使用同一个生成器对旧版和本版求解。旧版使用单独的工作树。脚本用固定种子生成 18 组混装清单，并增加 7 组数量变化的对照。每一对的柜型、间隙、门向和清单一致。脚本会在本地输出含坐标的完整结果。

~~~powershell
git worktree add --detach ../lp-floor-baseline de0cc7279ee479e74188167c17c458e5d43adc2e
node lp-current/frontend/scripts/compare-floor-plans.mjs ../lp-floor-baseline/lp-current/frontend lp-current/output/before 5
node lp-current/frontend/scripts/compare-floor-plans.mjs lp-current/frontend lp-current/output/after 5
node lp-current/frontend/scripts/audit-floor-plans.mjs lp-current/output/before lp-current/output/after
~~~

[本次实算摘要](release/floor-audit.json) 中 floor 为直接落地的件数，peak 为最高点，单位为厘米。18 组随机清单共 994 件，落地件数由 464 增至 829，单柜最高点的算术平均值由 188.5 cm 降至 82.0 cm。R08 沿用原方案，偏载仍需复核。25 组共 1,344 件，按每件两个进箱方向各 21 个位置检查，共 56,448 次采样。采样不代表连续轨迹或真实装卸设备验证。

普通干柜在货物净体积低于柜容 35% 时可尝试新增的低层排布。搜索范围为 4 到 160 件、至多 36 组，尝试不同列高、横排和配重组合，再验证实际坐标、支撑、偏载与进箱条件。高密度装载等仍使用原有求解路径。切换到智能推荐可能改变柜型，比对前应固定柜型。数字孪生按当前柜的实际摆放与装入顺序展示，可切换视角、分层、定位货件并回放。现场需复核门洞、承重、加固和设备条件。

航线动画按港口和时间估算进度，未接入 AIS。历史会话只保存在当前浏览器，恢复时重新取授权记录。
