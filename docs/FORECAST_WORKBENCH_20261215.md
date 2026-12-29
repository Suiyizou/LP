# 航运预测接入工作台

2026 年 12 月 15 日，两站沿用原域名和 HTTPS。用本站的工作台账号登录，在左侧「船期查询」下方选择「航运预测」，或点击工作台第 06 张卡片。预测页面左上角可以返回工作台。

| 站点 | 工作台 | 预测页 | 公网验收 |
| --- | --- | --- | --- |
| LP | [登录工作台](https://www.logisticspluscn.com/workbenches) | [打开预测](https://www.logisticspluscn.com/forecast/) | [登录页实拍](../output/playwright/forecast-workbench-20261215/lp-public-login.png) · [检查结果](../output/playwright/forecast-workbench-20261215/lp-public.json) |
| Drewes | [登录工作台](https://www.dreweslogistics.com/workbenches) | [打开预测](https://www.dreweslogistics.com/forecast/) | [登录页实拍](../output/playwright/forecast-workbench-20261215/drewes-public-login.png) · [检查结果](../output/playwright/forecast-workbench-20261215/drewes-public.json) |

## 使用和验收

工作台直接打开当前站点的预测页。可以切换「集装箱」「干散货」「中国出口」。未登录时先进入本站工作台登录页，登录后选「航运预测」。本次只复用已有工作台登录态。客户门户保持原样，未修改现有账号、角色规则或 Auto-booking。

登录后截图来自本机 Chrome，使用隔离测试库的临时账号，实际调用对应服务器的预测服务。两站均通过卡片和侧栏跳转、三页数据加载、刷新返回、英文模式、390 像素宽度和跨标签页清除登录态测试。原有船期、独立订舱入口及装箱货物清单也已实际点击复核。

| 场景 | LP | Drewes |
| --- | --- | --- |
| 工作台 | [入口](../output/playwright/forecast-workbench-20261215/lp-card.png) | [入口](../output/playwright/forecast-workbench-20261215/drewes-card.png) |
| 集装箱 | [运价趋势](../output/playwright/forecast-workbench-20261215/lp-container.png) | [运价趋势](../output/playwright/forecast-workbench-20261215/drewes-container.png) |
| 干散货 | [市场研判](../output/playwright/forecast-workbench-20261215/lp-bulk.png) | [市场研判](../output/playwright/forecast-workbench-20261215/drewes-bulk.png) |
| 中国出口 | [出口展望](../output/playwright/forecast-workbench-20261215/lp-exports.png) | [出口展望](../output/playwright/forecast-workbench-20261215/drewes-exports.png) |
| 移动端 | [手机布局](../output/playwright/forecast-workbench-20261215/lp-mobile.png) | [手机布局](../output/playwright/forecast-workbench-20261215/drewes-mobile.png) |

正式站用独立浏览器匿名验收。两个域名均验证了登录跳转、页面与静态资源、工作台两份发布文件的 SHA-256、未知路径 404、四个数据及健康接口匿名 401。未使用正式用户账号验收。Drewes 首次发布检查将独立宣传首页误判为工作台并自动回滚。随后分开核验，确认宣传首页内容哈希不变，重新发布通过。

## 运维交接

- 未改 DNS、安全组、数据库、预测进程或业务容器。两站主机 Nginx 已验证配置并平滑重载。预测服务仍按原配置监听 18636。本次没有对公网放行该端口。它自身未鉴权，后续应保持公网不可直连。
- 预测静态页只加载外壳。数据和健康接口由 Nginx 向本站 `/api/auth/me` 验证现有登录态。向预测进程转发时不传入浏览器请求头。只允许清单中已有的页面、资源和只读接口。新路径需加入 [路由模板](../docker/forecast-workbench/routes.conf.in) 后再发布。
- 本次使用 12 月 12 日发布源码的隔离副本。工作台卡片和导航由两份 Vue 模块更新，Nginx 按当时的入口文件名注入 import map。**下次完整构建前，需将 [LP 补丁](../docker/forecast-workbench/lp.patch) 和 [Drewes 补丁](../docker/forecast-workbench/drewes.patch) 分别合入对应的正式前端源码**，以免入口随文件名变化消失。保留预测路由、[登录衔接脚本](../docker/forecast-workbench/session.js) 与返回按钮样式。合入源码后可移除本次专用的模块替换和编码配置，保留原有船期定制。当前 [打包脚本](../docker/forecast-workbench/package.py) 针对本次源码快照。
- 两台服务器各自的发布文件在 `/srv/forecast-workbench/20261215/`。Nginx 站点文件为 LP 的 `/etc/nginx/sites-available/www.logisticspluscn.com` 和 Drewes 的 `/etc/nginx/sites-available/cargo-planner`。各自的 `/var/backups/forecast-workbench-20261215/` 保留 `previous.conf` 和 `installed.conf`。回滚前检查文件是否另有更新，避免覆盖后续改动。恢复原站点配置后执行 `nginx -t`，通过后平滑重载并复测。
