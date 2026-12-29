# LP 公开铁路装箱

[公开入口](https://www.logisticspluscn.com/rail/) · [一页图解](../output/pdf/LP-铁路装箱公开版一页图解.pdf) · [公网截图](../tmp/lp-public-rail-20261216/online/03-result.png)

2026-12-16 北京时间 11:50 已上线。仅分享带末尾斜杠的 /rail/。收件人打开看到均衡托盘示例，再导入自己的单表清单。分享不会转交任何人的数据，刷新会恢复示例。文件解析、求解、预览与打印均在浏览器完成。页面不创建用户或会话。持有链接即可使用，noindex 仅用来减少搜索引擎收录。

## 发布与复验

- LP 镜像 lp-frontend:20261216-rail-public 在 lp-frontend:20261216-loading 上增加 9 个文件，保留原 2,020 个文件。主站入口哈希未变。没有修改 Auto-booking、货踪、SSO、数据库、端口或 Nginx 配置。
- 本版本源码快照在 [LP 发布目录](../tmp/lp-loading-20261216/frontend/src/publicRail/)，开发源码在 [frontend/src/publicRail](../frontend/src/publicRail/)。在 frontend 下运行 node --test src/publicRail/manifest.test.mjs 和 node src/publicRail/build.mjs。独立构建生成 dist-public/rail/，全量更新普通前端时须将该目录作为站点根目录下的 rail/ 一起保留。不得将主站 index.html 用于公开入口。
- 只使用当前配载版本的静态预检。实物重心、装载和加固条件需在现场复核。设备资料不足时，预检单仍会保留待复核状态。
- [浏览器实测](../tmp/lp-public-rail-20261216/online/qa.json) 覆盖空模板下载、缺重拒绝、导入、配载、顺序、三维和打印，含 390 px 手机视口。仅请求 9 个静态资源。2 类 8 件 7,200 kg，打印为 1 页。/planner/rail、/workspace/tracking/query、/workbenches 匿名访问仍要求登录。
- 主机部署记录 /home/ubuntu/lp-public-rail-20261216。只读验证 sudo python3 /home/ubuntu/lp-public-rail-20261216/deploy.py verify。须回退且没有后续发布时可在同一命令使用 rollback，恢复上个 LP 前端镜像及原 Compose 参数。
