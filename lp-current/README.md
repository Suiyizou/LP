# LP 正式工作区 · 20261230-twin-v1

这份源码对应 2026 年 12 月 30 日上线的业务工作区。仓库根目录的同名工程保留历史版本。请从本目录开始。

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

校验器先检查源码、锁文件及 PDF.js 资源，再比对 Vite 入口和生产入口。线上保留了先前的船期页面，构建后需按清单叠加 release/overlay 的三个文件。--assemble 仅在本地新建 output/20261230-twin-v1，不覆盖已有输出。不加参数只读校验。更新源码后旧清单会报差异，应对照下一次实际发布重新生成。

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

低层排布只适用于部分轻载干柜，单一货型、多组奇数、组合单元等情况会回到通用求解。使用其他方案时仍需检查实际摆放、门洞、承重与现场设备。航线动画按港口和时间估算进度，未接入 AIS。历史会话只保存在当前浏览器，恢复时重新取授权记录。
