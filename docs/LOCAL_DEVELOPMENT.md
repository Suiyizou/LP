# 本地整合开发入口

## 2026-12-11 LP 订舱独立入口

LP 前端已按独立子系统方式更新订舱入口，使用独立账号登录；本次没有修改 Drewes 或后端。当前 LP 前端镜像为 `lp-frontend:20261211-booking-subsystem`。维护源码仍在 `tmp/shipment-assignment-release-20261211/source/frontend`，增量打包与回退使用 `tmp/lp-booking-subsystem-20261211`，不能直接套用上一版恢复全部 importmap 的脚本。详情见 [订舱独立登录与磁盘维护](LP_BOOKING_SUBSYSTEM_20261211.md)。

## 2026-12-11 票单分配修复源码

本次两站票单分配与权限修复使用了各自线上精确匹配的模块化源码，交付说明见
[票单分配发布记录](SHIPMENT_ASSIGNMENT_RELEASE_20261211.md)。源码分别保存在
`tmp/shipment-assignment-release-20261211/source`（LP）和
`tmp/shipment-assignment-release-20261211/source-drewes`（Drewes）。
根目录的 `backend/`、`frontend/` 与现网架构存在差异，不能用其全量构建覆盖两站；后续票单功能维护应先核对该发布记录与线上版本。

2026-12-09起，已批准方案采用独立工作树进行整合开发：

`C:/Users/ASUS/.codex/worktrees/lp-local-reuse/ThirtyPartyShippmentTracking`

分支：`codex/local-reuse-20261209`。

工作树以D盘完整LP工作区实际源码为基础，包含已有查价/订舱、企业成员权限、邮箱与业务助手，并保留未提交成果。C盘项目的船期、陆运、跟踪Agent和装箱新能力已选择性合并，新增双行业运价研判首版。

本地入口：[航运市场研判](http://127.0.0.1:5310/customers/market-research)。当前交付、启停方式、测试证据及真实业务接入边界见 [本地首版交付说明](C:/Users/ASUS/.codex/worktrees/lp-local-reuse/ThirtyPartyShippmentTracking/docs/LOCAL_RELEASE_20261209.md)。

- [核对与复用清单](C:/Users/ASUS/.codex/worktrees/lp-local-reuse/ThirtyPartyShippmentTracking/docs/LOCAL_REUSE_BASELINE.md)
- [当前C盘本地回归结果](../output/local-reuse-20261209/BASELINE-VERIFICATION.md)
- [源码差异清单](../output/local-reuse-20261209/source-comparison.json)
- [已批准的整体方案](../output/platform-plan-20261209/LogisticsPlus系统整合与双运价智能体方案.md)

本轮未发布线上。集成验收与当前已有功能回归分别记录，不将历史报告视为当前运行状态。
