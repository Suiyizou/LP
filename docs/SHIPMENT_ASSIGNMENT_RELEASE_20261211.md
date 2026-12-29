# 票单分配与可见性修复（2026-12-11）

本次使用与两站线上版本匹配的独立源码实施，避免旧工作区覆盖线上已有功能。

## 业务流程

- 查询任务、手工新增和 Excel 导入先入库，无需选择客户。
- 票单管理支持按北京时间入库日期和查询任务/智能识别批次筛选。
- 支持单票、勾选和全部筛选结果统一分配给一个客户账号；跨页最多 500 票。
- 默认分配后客户立即可见。缺少有效跟踪数据时需补齐后发布，也可明确选择先保存草稿。
- 重复分配不会把已发布票单降为草稿。角色冲突或权限校验失败时，整次分配不部分生效。

## 已确认的权限缺口

Drewes 一名海外代理关联客户有 78 张已发布、有有效快照的票单，但员工参与权限记录只覆盖 48 张，遗漏 30 张。现在按当前有效客户分配关系动态授权，列表、详情和附件采用一致规则；解绑、撤销客户关联或禁用客户后，相应权限即时失效。没有客户分配的其他海外代理账号仍不可访问这些票单。

## 验证

- 后端 148 项相关测试通过；最终客户权限补跑 41 项通过。
- 前端 167 项票单相关测试、类型检查、国际化检查和生产构建通过。
- 最终“查看”入口修正后，两站类型检查及 LOCAL_QUEUE 构建通过；LP 61 项、Drewes 59 项相关回归通过。
- 浏览器使用隔离的模拟数据验证了日期及批次筛选、整批分配请求、默认客户可见和查询页面无需选客户，控制台无错误。
- 前端全量历史测试的已知基线/工作区缺文件问题见 [前端验证记录](../tmp/shipment-assignment-release-20261211/FRONTEND-VALIDATION.md)，未将它们计为本次通过项。

## 源码与发布材料

- [LP 匹配源码](../tmp/shipment-assignment-release-20261211/source)
- [Drewes 匹配源码](../tmp/shipment-assignment-release-20261211/source-drewes)
- [发布目录](../tmp/shipment-assignment-release-20261211)
- [后端变更清单](../tmp/shipment-assignment-release-20261211/backend-changed-source.json)
- [前端变更清单](../tmp/shipment-assignment-release-20261211/frontend-changed-files.json)

后端按类白名单增量发布，保留各站原有配置和其他类；前端保留各站品牌及已有功能。本次不增加数据库表，不批量改写历史客户分配。

## 两站线上部署

北京时间 2026-12-11 19:18 完成最终版本切换：

| 网站 | 最终版本 | 运行检查 |
| --- | --- | --- |
| [Drewes](https://www.dreweslogistics.com) | 原后端容器加载新 JAR；前端 `drewes-frontend:20261211-assignment-r2` | 健康 UP；JAR 与前端逐文件哈希通过 |
| [Logistics Plus](https://www.logisticspluscn.com) | `lp-backend:20261211-assignment` 与 `lp-frontend:20261211-assignment` | 健康 UP；JAR 与前端逐文件哈希通过 |

两站后端各替换 21 个类，其他 JAR 条目逐字保留。两个前端均验证为 LOCAL_QUEUE 模式，保留各站原有品牌、功能及 LP 订舱覆盖文件。

服务器发布及备份目录均为 `/home/ubuntu/shipment-assignment-20261211`，保留数据库备份、原 JAR、原镜像和路由备份。Drewes 数据库备份 460,379 字节，LP 347,083 字节；本次没有数据库迁移。

完整版本回退可在相应服务器执行 `sudo python3 /home/ubuntu/shipment-assignment-20261211/release.py rollback drewes` 或末参数为 `lp`。Drewes 仅回退最后一次前端修正使用 `sudo python3 /home/ubuntu/shipment-assignment-20261211/frontend-revision.py rollback`。

## 用户可见性与页面验收

- Drewes 管理员仍可见 86 票、员工管理正常显示 5 个账号；业务员可见 80 票。
- `Drewes_USA` 海外账号同一会话从 48 票恢复至 78 票，列表 API、页面及“跟踪总览 → 展示全部业务”一致。默认“未结束业务”显示 7 票。
- 发现并修复了海外用户列表“查看”误入实时查询而返回 403 的旧入口。最终直接打开已入库详情，真实详情 GET 返回 200，控制台无错误。
- 从跟踪总览打开已保存的运输节点、票单文件及留言面板均正常；未执行上传或发送留言。
- Drewes 管理端单票分配弹窗能加载真实客户，默认选中“分配后客户立即可见”；验收取消弹窗，未提交真实分配。
- LP 管理员仍可见 88 票、员工管理 2 个账号。日期、批次和分配入口及查询任务先入库页面均正常，控制台无错误。
- 批量分配写入流程已在隔离浏览器数据和后端事务测试中验证；未用生产票单进行试分配。
- 已删除本次 Drewes 5 个、LP 1 个临时验收会话，数据库查剩余均为 0，本地临时登录存储亦已清理；关闭了本次浏览器和本地预览服务。备份及回滚容器保留。

## 相似账号待确认

`Drewes_USA` 已关联客户；另一个账号 `DREWESUSA` 尚无客户关联，仍显示 0 票。已向用户询问甲方实际登录的账号，当前未收到确认，因此没有擅自转移或复制客户分配关系。

## 发布证据

- [Drewes 后端与首次部署校验](../tmp/shipment-assignment-release-20261211/drewes-deployment-verification.json)
- [Drewes 最终前端校验](../tmp/shipment-assignment-release-20261211/drewes-frontend-r2-verification.json)
- [LP 部署校验](../tmp/shipment-assignment-release-20261211/lp-deployment-verification.json)
- [Drewes 实际账号验收](../tmp/shipment-assignment-release-20261211/drewes-acceptance-after.json)
- [LP 实际账号验收](../tmp/shipment-assignment-release-20261211/lp-acceptance-after.json)
- [最终前端改动与补丁校验](../tmp/shipment-assignment-release-20261211/frontend-final-review.json)
- [最终入口修正验证](../tmp/shipment-assignment-release-20261211/FRONTEND-VIEW-R2.md)
- [临时验收会话清理证据](../tmp/shipment-assignment-release-20261211/acceptance-cleanup-final.json)
