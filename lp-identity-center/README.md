# LP 统一认证中心

## LP 与 Drewes 订舱直达（本地开发，尚未发布）

本轮以 [双站复测说明](tests/dual/README.md) 和 [本地实拍](../output/playwright/booking-sso/实拍验收.html) 为准。下文的 r8 和早期联调属于历史记录。新版默认保留独立入口，单独设置旧预览变量不能在正式环境打开回执。

- `LP_BOOKING_MODE=guarded` 配合 Booking 域反向代理，既能复用已核对的同主体会话，也在后续业务请求检查中心会话与权限。需显式允许用户名共享，预先配置固定的回环上游端口和订舱就绪标记。
- `LP_BOOKING_MODE=oidc` 只连接原有 OIDC 客户端，每次工作台进入均重新发起授权码流程。原版已签发会话在工作台外不主动回查，不能单靠此模式实现即时撤权。
- 不配置模式或配置 `independent` 维持独立登录。正式启用 Drewes 还需配置受信任的站点、独立密钥、用户目录及真实权限接口。测试开关不能作为上线参数。

详见 [修改清单与上线回滚方案](../output/playwright/booking-sso/交付与回滚.md)。没有对 142 或 2222 执行任何变更。

## 本机三角色联调

双击 [订舱角色业务联调.cmd](订舱角色业务联调.cmd)，用本机 `.local-demo/订舱角色联调账号.txt` 的五个账号登录。客户需填写客户码。登录后点「订舱平台」，在原版 Booking 中新建询价、比价、查看任务归属。只使用本机数据，外部船司和汇率使用模拟值。关闭全部试用窗口会清空临时业务库。

用 `订舱角色业务联调.cmd --check` 自动重跑并生成 [实拍报告](../output/LP-Booking-角色业务联调/五账号联调实拍.html)。此入口依赖本机 LP 前后端构建、本地原版 Booking 归档和测试环境，不能直接用作部署脚本。

## 之前的线上方案 · 原生订舱登录与 LP 身份接口

线上工作台 → `GET /oidc/booking` → LP 订舱联调弹窗 → 用户点击继续 → Booking 根地址。Booking 根据原生会话决定显示首页或原版密码登录页。两边的账号可以不同。

142 的 r8 启用了 `LP_BOOKING_PREVIEW=1`。联调客户端 `lp-booking-preview` 为进程内独立客户端，回调限定在 LP 的 `/oidc/booking/callback`，只申请 `openid`。它用 PKCE 和一次性事务核验授权码，向 `/identity/me` 读取角色后销毁本次访问令牌。服务端回执 30 秒内可获取一次，仅展示授权码前后四位。弹窗不提供 Booking 的正式凭证。关闭该开关并重载 LP 会恢复直接跳转，本地默认关闭。

订舱团队以后如需读取当前 LP 身份，须由自己的后端发起 OIDC 授权。参见 [接入说明和实测](../output/LP-原生登录与身份接口-20261218/Booking读取LP身份.md) 和 [Python 读取示例](examples/lp_identity.py)。读取接口不建立订舱登录，不绑定账号。

- `npm run test:booking-login` 用三类 LP 账号实际点击工作台入口。测试仅启动本机原版 Booking 归档，不安装 LP 插件、不提交原生登录表单。
- `npm run test:booking-preview` 额外检查脱敏、角色、移动端显示、回调及回执重放、撤权和原版登录页。
- `npm run test:receiver` 独立启动本机 Python 接收端和 Chrome，核对四个账号、授权取消、会话切换和重复回调。该测试不运行订舱应用。
- 两项本地验收使用隔离的回环端口，按顺序执行。下列旧版试验仅保留作历史联调，需测试进程显式打开 `LP_BOOKING_DEMO_SSO=1`。

## 本机试行 · 一次登录进入原版 Booking

双击 [订舱直达试用.cmd](订舱直达试用.cmd)，使用本机 `.local-demo/订舱直达试用账号.txt` 中的一组演示账号登录 LP。在工作台点击订舱，浏览器直接打开原版 Auto-booking 仪表盘。按提示授权即共享登录名、显示名、邮箱、角色和业务归属。没有个人邮箱的账号仍需先补齐。关闭全部试用窗口后会清除临时数据库。

本机启动器使用 LP 维护版 Vue 构建、模拟账号目录、真实 OIDC 服务和隔离的原版订舱实例。命令 `订舱直达试用.cmd --check` 用三个角色自动验收。前端源码位于 `tmp/lp-roles-142-20261216/frontend`，更改后在该目录重新执行 `node node_modules/vite/bin/vite.js build --outDir dist-direct-20261218`。原有分步授权和全菜单演示另行保留。

该功能默认关闭，仅在本机直达试用进程启用 `LP_BOOKING_DIRECT_ENTRY=1` 和 `LP_BOOKING_SHARE_USERNAME=1`。工作台在当前视图点击后提交同源 POST，中心核验账号、会话、资料和菜单版本，发出 30 秒一次性确认。接下来的标准授权码流程仍由订舱后端完成。普通 GET 链接不生成这份确认。

线上没有启用直达。只在隔离的 PostgreSQL 实例执行 `booking_adapter/bindings.sql`，按签发方和用户标识一对一绑定原生账号。管理员和员工分别使用独立的普通账号，客户绑定原版仅询价账号。LP 角色由 Booking 后端读取，保留原版模板和密码入口。原生账号与 LP 会话相互替换，不会自动绑定全局管理员。切换身份前先关闭旧订舱标签页，旧页面上已渲染的内容不会自动消失。

本机仅验收登录与只读访问。详见[适配说明](../output/LP-订舱直达-20261218/原版Booking接入说明.md)和[三角色实拍](../output/LP-订舱直达-20261218/三角色实测.html)。本地试验使用测试目录和回环地址，生产环境不得打开测试模式。

## 客户页面 · 2026-12-18

142 仅更新了 LP 客户工作台样式，保留 r8 订舱入口。发布来源是维护前端 `src/modules/customer-space/customerWorkspaceTheme.css`，部署脚本与本地检查位于 `tmp/lp-r9/`。线上操作见[实拍步骤](../output/pdf/LP订舱操作-用户版.png)。

## 已有发布记录

20261218-r8 已于 2026-12-18 18:58 在 142 启用 LP 联调弹窗，沿用原版 Booking 会话。原生订舱应用及其正式客户端未改动。

LP 认证中心 20261218-r7 已于 2026-12-18 发布到 142。工作台直接打开 Booking 根地址。线上 [员工](../output/LP-订舱原生入口-r7-20261218/employee.json) 和 [客户](../output/LP-订舱原生入口-r7-20261218/customer.json) 在全新浏览器会话下均到达原版登录页。未变更 Booking 主机和既有适配路由。

LP 认证中心 20261217-r6 已于 2026-12-17 发布到 142，启用了经用户同意的 LP 登录名共享。原版 Auto-booking 的原生会话接入只在本地隔离实例验证。现网保留订舱已有的 /sso/workspace 适配页。本次没有修改订舱服务。

线上 [个人信息](https://www.logisticspluscn.com/identity/profile) 支持登录后回到个人信息页。有订舱权限的用户可保存并进入订舱。员工与管理员在工作台的「个人信息」中直接读写同一份邮箱。工作台使用 GET /oidc/userinfo 及 PUT /oidc/profile/email，两者均校验当前用户和 X-LP-View。自填邮箱未验证归属。线上使用 LP 原有账号目录，本机试用账号不能登录线上。开发交接文档见 [Auto-booking 线上接入说明](../output/LP-SSO-r6-20261217/Auto-booking线上接入说明.md)。

## 本机试用

双击本目录的「启动本机试用.cmd」。第一次启动会在本机生成三组独立六位数字密码，账号单保存在 `.local-demo/试用账号.txt`，重启后密码不变。请只将对应角色的资料提供给试用者。此入口使用本机已安装的 Node、Chrome、OpenSSL、Python、PostgreSQL 和已归档的原版订舱源码。

1. 使用 `lin`、`zhou` 或 `yungu` 登录。只有客户 `yungu` 需填客户码 `1001`。
2. 在「个人信息」核对显示名称、LP 用户名、角色和预填的示例邮箱。选择「保存并进入订舱」后核对授权页，再进入原版仪表盘。
3. 换人时在订舱页面右上角点「退出」，再确认切换。试用完关闭专用浏览器，待启动窗口自行关闭。临时数据库、会话和试用期间的资料修改会清除。

试用服务只监听本机地址，仅使用模拟身份和 @example.org 邮箱。本机原版联调会在授权页明确告知共享 LP 用户名。工作台入口、订舱登录之外的交易和管理操作不在本次试用中。运行 `npm run test:trial` 会在同一浏览器连续核验三种身份并把截图写入 `artifacts/trial/`。

### 五菜单只读联调

关闭其他本机试用窗口后双击「订舱全菜单联调.cmd」，或运行 `npm run preview:booking`。账号仍用本机试用账号。确认授权后直接进入原版仪表盘。左侧依次可打开仪表盘、询价任务、比价结果、我的订单、系统设置的基础资料页。右上角显示授权的邮箱、显示名称、LP 用户名及角色。切换身份请使用右上角退出。关闭专用浏览器即清除本次样例。

这条路径使用临时库的三个独立非管理样例账号，统一用原版普通用户菜单。LP 主体、业务角色与原版演示账号分开，身份角标仅在本机渲染时替换。订舱服务外层按只读页面清单放行请求，不开放交易、写操作、后台任务或管理接口。该试用方式不能部署到生产环境。运行 `npm run test:preview` 验证三次登录、五个菜单、写入拦截和退出，结果在 `artifacts/preview/`。原有 `npm run test:native` 继续验证分角色行为。

## 用户流程

1. 管理员、员工和客户共用一个 LP 登录页，客户另填客户码。LP 账号目录决定角色，登录页没有角色选项。
2. 缺少有效个人邮箱时，密码通过后先补填。保存后才可以继续，个人资料不能清空邮箱。已有邮箱的账号跳过补填。
3. 管理员和员工默认进入工作台，客户默认进入本企业票单页。工作台的订舱入口打开原版 Booking。LP 切换账号不切换独立的 Booking 登录。
4. 当订舱方另外发起身份授权时，首次授权显示将共享的信息，取消时不签发授权码。同一会话再次请求相同或更小的授权范围时免确认。更换已共享的邮箱、调整菜单权限版本或重新登录后需要重新授权。退出 LP 会使该会话的令牌失效。

## 身份信息

在有效的订舱授权下，使用同一个 access token 读取以下两个 LP 接口。

| 接口 | 返回值 |
| --- | --- |
| `GET /identity/me` | `sub`、`role`。请求并获准 `openid email` 时还返回 `email` 和 `email_verified` |
| `GET /identity/access/booking` | 订舱访问权限、`sub`、`role`、`displayName`、`namespace`、`ownerKey`、`customerId`、`expiresIn` |

新版本提供可选的 `LP_BOOKING_SHARE_USERNAME=1`。默认关闭，142 线上 r6 和本机原版联调已开启。开启后，授权页明确列出 LP 用户名，订舱专用的访问接口增加 `username`。授权记录绑定本次同意共享的登录名，旧授权不能静默增加字段。用户名变化或切换该选项后须重新授权。订舱应将 LP 登录名与原生账号、显示名、个人邮箱分开存取。

两个接口在服务端通过 Bearer token 访问。当前角色值为 `admin`（管理员）、`employee`（员工）、`customer`（客户）。发货人和收货人均属于客户。核对两个响应的主体和角色是否一致，订舱访问资格以第二个接口成功返回为准。菜单权限撤回后，访问接口返回 403，用户信息接口仅保留 `sub`。退出后两个接口均返回 401。

个人邮箱保存在认证中心，按 LP 主体区分。自填地址只做格式校验，标记为 `email_verified: false`。身份以签名校验后的签发方和 `sub` 为准，不能用邮箱绑定原生管理员。企业联系邮箱、登录名均不能替代个人邮箱。授权页所示姓名来自订舱访问接口的 `displayName`。原版订舱的菜单、数据可见范围及业务操作均未调整。

## 本地验收

本机复验使用 Node.js 22.23.4、OpenSSL 和已安装的 Chrome。包内不含依赖、会话、测试证书或密钥。进入本目录后执行以下命令。

```sh
npm ci
npm test
```

- `npm run demo:seed` 只在本机 `.local-demo/` 初始化演示管理员 `internal:101` 的示例邮箱 `admin@example.org`。已有有效地址不会被覆盖。生产服务不读取这个目录。
- `npm run test:identity` 使用四个合成身份及临时凭据，检查缺失和非法邮箱、取消授权、增减授权范围、资料更新和旧授权、撤回及恢复权限、退出和再次登录。
- `npm run test:ui` 用 Chrome 验证登录、重试、资料、切换、权限提示、退出及失效状态。截图输出到 `artifacts/`。
- `npm run test:roles` 在隔离的 Chrome 会话中分别走完三类账号的登录。演示管理员读取上述本地示例，员工和客户在页面补填邮箱。使用本地测试接收端验证授权码、PKCE、签名、主体、邮箱、角色及退出失效，截图和脱敏结果输出到 `artifacts/roles/`。
- `npm run report` 从刚完成的角色测试生成离线查看页 `artifacts/roles/三角色单点授权实测.html`，可按角色和步骤对照截图与实际返回值。
- 默认 `npm test` 使用回环地址与 19415、19443、19482 端口。19444 仅作协议校验。原版订舱验收单独运行，见下文。

## 原版 Auto-booking 本地联调

运行 `npm run test:native`。这套 Windows 验收脚本依赖本机已归档的上游提交 `7759130`、原 OIDC 客户端、Auto-booking 的 Python 环境与 PostgreSQL 16 工具。具体路径见 `tests/native/run.py`、`tests/native-sso.cjs` 和 `tests/native/pg.cjs`。录制时先将 Playwright 的 FFmpeg 安装在本项目 `.playwright/bin` 或指定的 `PLAYWRIGHT_BROWSERS_PATH`，设置 `LP_RECORD_NATIVE=1` 后运行测试，再运行 `node tests/native/report.cjs`。

1. 对照归档和 726 个文件的哈希，在临时目录启动原版 FastAPI 应用、独立 PostgreSQL 数据库和本地 LP 认证中心。原版应用通过 HTTPS 监听 127.0.0.1 的 19444 端口，数据库仅监听本机 19483。使用原版迁移到 042，补齐 035 所需船司基础数据。
2. 浏览器从 LP 的 `/oidc/booking` 发起登录。原登录中心完成认证，订舱端用授权码及 PKCE 换取令牌，校验签名和身份，读取邮箱与角色。登录目录使用模拟身份。
3. 仅限临时库，授权适配层用三条固定主体和角色建立原生演示账号。邮箱来自 LP，原生账号由 `create_user` 创建。原生认证中间件校验应用会话，首页与询价页由原版路由及模板渲染。未改写 HTML 或客户端用户名，未绑定线上原生账号。
4. 逐角色核对邮箱、任务隔离、免密再次进入和 LP 退出。仅开放验收所需的读页面，禁用下单、支付和后台任务。测试结束关闭服务并清理临时库。测试适配层中的演示主体及角色映射不能用于生产授权。

## 摄影素材

复用项目已收录的 Unsplash 航运照片。登录页使用 [Bent Van Aeken 拍摄的集装箱船](https://unsplash.com/photos/an-aerial-view-of-a-cargo-ship-in-the-ocean-0A7YwYhZhWw)，保留 [Albert Stoynov 拍摄的港口](https://unsplash.com/photos/container-ship-and-cranes-at-a-busy-shipping-port-oL3wEM0JEwQ) 原有资源路径。图片与品牌标识均由认证中心本地提供，登录页面无需向第三方请求图片、字体或脚本。

