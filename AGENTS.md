# LP 主系统开发入口

LP 主系统当前源码位于 `lp-current/`。前端和装箱 Worker 使用 `lp-current/frontend`，后端使用 `lp-current/backend-v3`，身份服务使用 `lp-current/center`。核对实际发布清单 `lp-current/release/manifest.json`。历史检出可能包含根目录 frontend、backend、lp-identity-center 或 tmp 里的旧副本。除非任务明确涉及历史版本，避免在旧副本改动或构建 LP 主系统。独立采集服务、其他业务系统和离线渲染器仍按各自目录维护。

装箱变更先阅读 [历史与检查入口](docs/PACKING_CHANGELOG.md) 和 [正式工作区维护说明](lp-current/AGENTS.md)，对照历史问题选取复现清单，复跑相关测试并把真实验收结果追加至开发日志。区分本地试验、Git 提交与已发布版本。
