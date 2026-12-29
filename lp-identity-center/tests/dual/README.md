# 双站共用原版 Booking 的本地回归

## 当前验收流程

在项目根目录用 PowerShell 顺序执行以下命令。测试仅监听本机，不需修改 hosts。不要同时启动历史联调。首次构建前，若使用未修改的 LP 归档，先在项目根用 `git apply --check --directory=tmp/lp-roles-142-20261216/frontend lp-identity-center/tests/dual/lp-workbench.patch` 检查，再应用差异。当前工作区已经应用。

```powershell
$node = 'D:/nvm/nvm/v22.23.4/node.exe'
& $node --test lp-identity-center/tests/dual/config.test.mjs lp-identity-center/tests/dual/sources.test.mjs lp-identity-center/tests/directory.test.mjs lp-identity-center/tests/store.test.mjs
& $node lp-identity-center/tests/dual/lp-build.cjs
& $node lp-identity-center/tests/dual/drewes-build.cjs
& $node lp-identity-center/tests/dual/baseline.cjs
& $node lp-identity-center/tests/dual/baseline.cjs --benchmark
& $node lp-identity-center/tests/dual/run.cjs --benchmark
& $node lp-identity-center/tests/dual/run.cjs
if ($LASTEXITCODE -ne 0) { throw '双站联调未通过' }
& $node lp-identity-center/tests/dual/sso-gallery.cjs
```

基准依赖本机保留的 `.local-demo/before-721fdf6` 和 LP 旧构建，仅用于还原旧流程。已有 before.json 时可跳过基准命令。新版使用 LP 的 dist-booking-sso-latest 和 Drewes 的临时构建，录屏需要 `LP_FFMPEG` 指定支持 libx264 的 FFmpeg，或使用本机 .playwright/recording 下的版本。结果写入 `output/playwright/booking-sso`。单测异常链路可运行 `run.cjs --edges`，该模式不生成正式报告。

原版 Booking 在 19446 接受本地 HTTPS，19444 是同域网关。原版回调地址仍为 19444。浏览器不对 19446 放行。入口服务器直接提供已核对摘要的原版公开 /static 资源，其他请求全部通过网关。两站各有独立 Spring 与临时 MySQL，Booking 单独使用临时 PostgreSQL。Drewes 归档缺少菜单接口，测试按主体和角色另行分配可撤销的权限。正式配置不启用该权限源。回归会故意中断本机临时账号目录、修改临时角色和会话有效期。使用完自动销毁测试数据。

可用一次 `run.cjs --verify-all` 代替以上两次新版 run.cjs 命令。先在五个新浏览器上下文中测量无录屏时间并逐次退出，再使用独立上下文跑六角色实拍和异常测试。另保留最初全量代理的历史数据 bench-gateway-all.json 供排查，不纳入最终五组中位数。

## 历史双站实验

入口为项目根目录下的 PowerShell。使用本机 Node 22.23.4、Chrome、OpenSSL 和已安装的 Playwright。启动器依赖本机 Spring 编译产物、MySQL、PostgreSQL、Booking Python 虚拟环境。路径见 `../native/lp-spring.cjs`、`../native/pg.cjs` 和 `booking.cjs`。

## 本地依赖

- `tmp/lp-roles-142-20261216` 中的 backend-v3 和 frontend/dist-direct-20261218
- `tmp/shipment-assignment-release-20261211/source-drewes` 中的 backend 和 frontend。构建脚本只修改 `tmp/drewes-oidc-lab` 内的副本
- `tmp/booking-pristine-e2e3886` 中的 app、alembic、verified.json。启动时核对原版清单和文件摘要，无需生产配置或生产数据库

```powershell
$node = 'D:/nvm/nvm/v22.23.4/node.exe'
& $node --test lp-identity-center/tests/dual/sources.test.mjs lp-identity-center/tests/directory.test.mjs lp-identity-center/tests/store.test.mjs
& $node lp-identity-center/tests/dual/drewes-build.cjs
if ($LASTEXITCODE -ne 0) { throw 'Drewes build failed' }
& $node lp-identity-center/tests/dual/run.cjs --legacy
if ($LASTEXITCODE -ne 0) { throw 'Dual-site checks failed' }
& $node lp-identity-center/tests/dual/gallery.cjs
```

脚本会重新生成 `output/LP-Drewes-Booking` 里的验收截图、results.json 和离线实拍页。每轮随机生成本地密码和短期证书，并创建独立数据库。不要同时运行占用同一组端口的其他用例。LP 与认证中心使用 localhost 的 19443，Drewes 使用 drewes.localhost 的 19445，原版 Booking 使用 127.0.0.1 的 19444。浏览器仅放行三个测试站点，Booking 进程禁用非本机连接。测试完成后关闭临时服务。

## 身份与权限

双站逻辑仅随本地实验开关开启。认证中心根据已注册的工作台客户端选择用户目录。两站保留原登录名及站内编号，Booking 接收同一签发者下的不同主体标识。LP 主体沿用原值，Drewes 内部用户使用保留的大整数区间并按字符串传输，客户使用独立前缀及原编号的稳定摘要。禁止把返回的主体转成 JavaScript 数值。正式接入前须核对历史数据中的保留编号及前缀。

Drewes 实验环境对三个已确认角色开放业务、订舱入口。原版 Booking 继续负责权限。用户标签带平台名，任务名称由脚本填写，客户记录按 Booking 原生规则跨站展示。没有把普通管理员提升为超级管理员。切换平台会替换当前 Booking 会话，换人前需要单独退出 Booking。
