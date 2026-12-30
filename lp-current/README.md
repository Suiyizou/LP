# LP 工作区源码快照 · 2026-12-30

本目录保存本地新版工作区。仓库根目录的旧版工程保持原状。本分支供复核，尚有测试和国际化问题，未发布。

| 路径 | 内容 |
| --- | --- |
| frontend | Vue 工作区、客户追踪、多式联运路线、装箱、账号管理和测试 |
| backend-v3 | Java 17 后端、数据库迁移和测试 |
| center | 统一身份服务，配套的目录和登录 UI 测试放在本目录根部 |
| scripts/lib | Vue 脚本检查 |
| tracking-service/public | 前端兼容测试用的既有公开资源，仅包含测试依赖的文件 |
| docker-compose.yml | 已脱敏的本地测试输入，供迁移归属测试读取。未打包部署环境、私钥或生产采集服务 |

## 复核

在 frontend 运行 `npm ci` 后可分别执行以下检查。

```sh
node --test test/tracking-route-status.test.mjs test/customer-ocean.test.mjs test/customer-tracking.test.mjs test/ocean-tracking.test.mjs
npm run test:features
npx vue-tsc -p tsconfig.vue.json --noEmit
npm run build:local-queue
```

在 backend-v3 运行 `mvn test`。身份服务使用 center 下的锁文件，在 center 执行 `npm ci`，返回本目录执行 `node --test directory.test.mjs login-ui.test.mjs`。不要把测试用的 compose 文件用于上线。

## 本次复核结论

- Tracking 32 项通过。模拟数据可显示上海至奥克兰海运、奥克兰至亚特兰大铁路续程和分段船期。铁路连线为端点示意。未验证真实铁路站场或生产采集覆盖。
- 全量前端 1103 项，1101 通过。客户表单失败重试测试未填账号和密码，被表单提前拦截。持久工作区测试未注入 LiveGuide 组件。
- Vue 类型检查和单独的 Vite 打包通过。正式 LOCAL_QUEUE 构建的国际化扫描在 7 个文件报告 53 处新增中文行，尚未通过。
- 身份目录和登录 UI 22 项通过。后端 614 项中 609 通过、4 跳过、1 报错。CopilotWorkflowTest 在兼容客户码校验处报错。单独还原前一版六个密码和姓名规则文件仍可复现。
- 管理员新增员工、海外代理、管理员时，AdminEmployeeDialogs.vue 的提交逻辑仍有 12 位下限。浏览器里 6 位及 11 位密码被拦截，提示却写至少 6 位。
- 除明确标注 PLANNED 或 ESTIMATED 的事件外，单独带 planned=true 或仅有 estimatedAt 的 Empty Returned 记录仍会触发已还空。需补齐来源边界检查。
- 96 件混装样本以 2、3、24 为 20GP 柜数上限，快速和标准模式均用 2 柜，利用率约 96.28%。

