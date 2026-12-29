# 票单分配第二轮发布与验收记录

2026 年 12 月 12 日，时间均为北京时间。

[完整操作指南和 41 张截图](../output/playwright/shipment-assignment-round2-20261212/两站票单分配实拍.html) · [原图及说明压缩包](../output/playwright/shipment-assignment-round2-20261212/两站票单分配实测_20261212.zip) · [实测记录](../output/playwright/shipment-assignment-round2-20261212/实测记录.json)

## 正式站

| 站点 | 发布核验完成 | 文件与服务 | 入口记录 |
| --- | --- | --- | --- |
| [Drewes](https://www.dreweslogistics.com/workbenches) | 20:51:38 | [运行文件一致，服务 UP](../tmp/shipment-assignment-round2-20261212/drewes-deployment-verification.json) | [页面检查](../tmp/shipment-assignment-round2-20261212/drewes-public.json) |
| [LP](https://www.logisticspluscn.com/workbenches) | 20:52:33 | [运行文件一致，服务 UP](../tmp/shipment-assignment-round2-20261212/lp-deployment-verification.json) | [页面检查](../tmp/shipment-assignment-round2-20261212/lp-public.json) |

已核对后端包、前端文件、跟踪页和脚本。浏览器匿名打开工作台、跟踪页和需要登录的任务与票单入口。LP 的订舱入口可打开独立账号登录页，未登录或提交订单。两站均未执行数据库结构迁移，未在正式业务库创建测试账号或改动客户归属。没有逐个验证甲方历史账号。

## 操作和修复

1. 运输跟踪 → 追踪任务 → 任务清单。审核后执行入库，无需选择客户。旧导入草稿重新保存或执行时会清除旧分配和自动发布设置，保留已发布历史。
2. 在任务记录点击「查看本批次票单并分配」，也可以在票单管理按入库日期筛选。日期可包含多个批次，单批业务建议用任务入口。切换筛选或请求失败会清空过期列表、勾选和分配对话框。
3. 核对票号和数量，点击「分配筛选结果」，选择客户。需要马上开放时勾选「分配后客户立即可见」。待补录票需要先补齐有效跟踪数据。重复分配时取消勾选不会撤销原有发布。结果按实际可见和草稿数量显示。
4. 客户登录默认显示全部业务，可切换至仅看未结束。修复渠道状态请求导致客户跳回首页的问题。海外员工按当前有效关联查看已入库票，隐藏无权限的实时查询入口。「已绑定用户」按实际关联展示，新增分配和初次发布使用一致的时间来源。

## 独立测试库的实测结果

每站启用单独的 MySQL 数据库及业务服务，用合成数据和独立登录会话复测。通过业务接口准备草稿、补录跟踪信息，在浏览器中审核两行、执行入库、按批次分配并切换账号核对。没有调用外部智能识别或船司实时查询。两站各 19 张业务截图，另有 3 张正式站入口截图。

| 角色 | 分配前 → 后 | Drewes 票号 | LP 票号 |
| --- | --- | --- | --- |
| 发货人 A | 0 → 2 | QA-3234C0-A1、QA-3234C0-A2 | QA-64AC2E-A1、QA-64AC2E-A2 |
| 同角色发货人 B | 1 → 1 | QA-3234C0-B1 | QA-64AC2E-B1 |
| 只关联 A 的海外员工 | 0 → 2 | A1、A2 | A1、A2 |

两站按日期均查到 3 张，按目标批次只查到 2 张。A 切换到未结束业务只见在途 A1，切回全部可见已结束的 A2。重复分配 A2 且不勾选立即可见时，原发布保留。撤回 A2 发布后，A、B、员工分别可见 1、1、2 张。再解绑 A2 后分别为 1、1、1 张。恢复后回到 2、1、2 张。见 [Drewes 记录](../tmp/shipment-assignment-round2-20261212/drewes-scope-validation.json) 和 [LP 记录](../tmp/shipment-assignment-round2-20261212/lp-scope-validation.json)。

## 回归与限制

- 两站前端合计 638 项通过，类型、翻译和构建检查通过。后端合计 955 项通过，2 项因各站源码快照缺少上一级 docker-compose.yml 无法完成。两处均为 DatabaseMigrationOwnershipTest 的同一配置检查。已另行核对正式 MySQL 容器没有挂载初始化脚本目录，测试库通过 Flyway 初始化。
- 两站分别补测跨页 100 + 1 张，均完整分配 101 张，未带入另一批票。模拟切换批次失败后结果和勾选均为空。测试库部分国旗资源请求返回 401，页面显示国家缩写，票号和数量已另用业务接口核对。
- [LP 磁盘记录](../tmp/shipment-assignment-round2-20261212/lp-space-final.json)显示，清理本次重复发布包后可用约 1.33 GiB，距附件写入阈值约 0.33 GiB。前端、跟踪和后端容器均已设置日志轮转，每个保留 3 份，每份 10 MB。保留回滚材料及数据库备份，建议优先扩容。Drewes 发布时可用约 20.9 GiB。
- 测试结束后已停止本机两套服务、代理及独立 MySQL，核对五个端口已关闭，移除临时明文账号凭据。截图指南支持离线查看。

## 代码归档

本轮基于两站各自的发布源码快照构建。主项目目录中的旧版本未覆盖。发布差异按站点分别保存。

| 站点 | 主应用 | 跟踪页 |
| --- | --- | --- |
| Drewes | [前后端和测试](../tmp/shipment-assignment-round2-20261212/drewes-release.patch) | [跟踪页补丁](../tmp/shipment-assignment-round2-20261212/drewes-tracking.patch) |
| LP | [前后端和测试](../tmp/shipment-assignment-round2-20261212/lp-release.patch) | [跟踪页补丁](../tmp/shipment-assignment-round2-20261212/lp-tracking.patch) |
