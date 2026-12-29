# LP 海运与铁路装箱发布记录

2026 年 12 月 16 日 11:08（北京时间）切换 LP 主站前端，公网复测通过。叉车三维动画及其试验性动态碰撞回放未发布。已有静态三维装箱视图继续保留。

## 使用入口

- [工作台](https://www.logisticspluscn.com/workbenches) → 装箱工具 → [海运货物清单](https://www.logisticspluscn.com/planner/cargos) → [装箱结果与导出](https://www.logisticspluscn.com/planner/results)。先核对货物外廓、单件毛重、固定方向、保持朝上和禁压标签。展开「叉车与箱门参数」，核对开门端和净空。切换门端时逐件顺序会重新计算。
- [铁路装箱](https://www.logisticspluscn.com/planner/rail) 支持管理员、业务人员与海外代理。可直接输入，也可从海运货单转交副本。铁路按图右端为门。先检查配载和重心，再检查逐件进箱顺序。
- 进箱图中数字是作业步骤，P 编号是本次排布的货位。橙色表示当前件，深蓝是已放，浅色是待放。修改叉车条件后先看即时复核结果，必要时点「按当前条件重新配载」。海运 PDF 第 2 页和铁路预检单标明进箱方向及逐件表。
- 此版按端门直进直退和矩形包络进行预检。叠装、缺少设备参数或采用参考门洞时需要复核。未测量现场叉孔、轮压、转弯、月台或坡板承载及加固强度，不能替代实车和承运方验收。

## 发布包实测

本地使用与生产部署相同的前端资源，登录隔离开发后端。货单、门洞和叉车参数均为测试值。截图来自浏览器，PDF 为系统实际导出或浏览器打印。

| 项目 | 实测结果 |
| --- | --- |
| 海运 20GP，8 件，6,960 kg | 右端进箱首件 P001，左端首件 P007。需预留 12 cm 时，原排布仅 0.5 cm 被拦截，重排后最近 53.5 cm。[页面](../tmp/lp-loading-20261216/sea-reserved-06.png) · [PDF](../tmp/lp-loading-20261216/sea-reserved.pdf) |
| 海运限高 | 通行总高 230 cm，门洞净高 228 cm，取消步骤并标记诊断。[诊断单](../tmp/lp-loading-20261216/sea-failed.pdf) |
| 铁路 20GP，8 件，7,200 kg | 左右重心偏移、前后半箱重量差和转向架承重差估算均为零。8 步演示完成。[第 4 步](../tmp/lp-loading-20261216/rail-04.png) · [预检单](../tmp/lp-loading-20261216/rail.pdf) |
| 铁路设备条件变化 | 130 cm 叉长对 120 cm 托盘按全插试算，需 10 cm 间隔，实际 1 cm，P003 与 P001 冲突。另测工况允许载荷 850 kg、门外直线净长 300 cm，各自触发拦截。[冲突货位](../tmp/lp-loading-20261216/rail-fork.png) |

构建、国际化扫描、Vue 类型检查、装箱顺序、导入、间隙、朝向、铁路偏载偏重、求解及报表回归通过。增量包含 145 个静态文件，其中 144 个为新增指纹文件，唯一覆盖的已有路径为 index.html。保留船期定制、预测入口和原 LP 订舱地址。

## 正式站验收

- [公网检查记录](../tmp/lp-loading-20261216/live-smoke.json) 记录 6 个入口、14 个关键脚本或样式文件的哈希匹配结果。未登录访问装箱和工作台时出现登录页。预测页面返回 200，预测数据和健康接口匿名返回 401。[线上登录截图](../tmp/lp-loading-20261216/LP-online-login.png)
- [服务器复查](../tmp/lp-loading-20261216/result-verify.json) 对照发布前清单和新增文件核验 2,020 个文件，服务状态 UP。后端、跟踪、数据库容器标识及主机 Nginx 站点配置摘要未变。未使用正式账号执行装箱。
- 只发布 LP 前端。未部署 Drewes、Auto-booking、SSO 或独立预测服务，没有变更数据库、域名或公网端口。

## 版本留存

镜像 `lp-frontend:20261216-loading`，上一版 `lp-frontend:20261212-assignment2`。新版本基于 12 月 15 日已合入预测入口的 LP 前端隔离副本。后续部署请沿用 [发布源码](../tmp/lp-loading-20261216/frontend)、[本次变更清单](../tmp/lp-loading-20261216/changed-files.json) 和 [发布资源清单](../tmp/lp-loading-20261216/payload/lp/frontend/manifest.json)，保留船期覆盖和 LOCAL_QUEUE 模式。

LP 主机发布目录为 `/home/ubuntu/lp-loading-20261216`。运维复核可运行 `sudo python3 /home/ubuntu/lp-loading-20261216/deploy.py verify`。如经确认需要回退此版且其后没有其他发布，运行 `sudo python3 /home/ubuntu/lp-loading-20261216/deploy.py rollback`，再复核前端及原有入口。回退保留上一版镜像与原 Compose 配置，仅更新 frontend。
