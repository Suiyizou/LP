# LP 订舱独立登录与磁盘维护（2026-12-11）

用户确认订舱暂作为独立子系统，使用其自己的登录账号。本次调整 LP 主站入口，不把主站客户身份映射为订舱账号。

## 线上问题与处理方式

此前两个测试客户取得主站订舱 UI 会话时返回 200，随后嵌入页返回 503，正文为 `Platform quote service is not configured`。复核确认该错误来自主站自动身份对接链路。

现有独立入口为 [LP 订舱登录](https://booking.logisticspluscn.com/login)，HTTPS 证书有效，原生登录页返回 200。其正式域名主用 FRP 通道，备用 SSH 反向隧道；旧主站身份桥接固定走后者。独立原生登录不依赖这次报错的平台身份映射。

主站公开菜单进入 `/services/booking`，使用现有独立账号说明及新窗口登录链接。旧 `/customer-workspace/booking`、`/admin/booking-quote-audit` 链接也归一到该公开入口，清除原查询参数及片段，不要求先登录主站，不再自动加载订舱 UI 会话或平台审计页面。外链使用 `noopener noreferrer`。

订舱子系统自己的账号、角色和业务权限保持由该系统管理。本轮没有新建独立订舱账号，没有提交询价或订舱订单，也没有修改原有身份桥接后端接口。

## 发布范围与验证

- LP 前端 8 个源码/测试文件；Drewes、Java 后端、数据库及订舱子系统未变更。
- 46 项相关回归、类型检查、国际化扫描和 LOCAL_QUEUE 生产构建通过，保留 15 船司构建配置。
- 仅移除旧的订舱 URL 覆盖文件，其 LP 域名配置已纳入源码及构建参数。船期覆盖文件与样式继续保留。
- 船期覆盖文件按新构建的源符号身份重绑导入别名；独立复核 22 组导入、146 个绑定通过，33 个发生变化的别名保持原语义。文件主体除导入路径及绑定以外不变。
- 最终包检查 218 个文本资源、1,841 条依赖、782 组具名导入，缺失依赖为 0。
- 发布脚本校验候选/回滚镜像身份、预览和上线文件哈希、后端容器及 JAR 不变；只更新前端并设置日志轮转。故障时只回退前端。

北京时间 2026-12-11 22:44:58 已完成 LP 前端切换。线上文件哈希匹配，后端容器和 JAR 保持不变，健康检查为 UP；前端日志限制已确认生效。最终组装包的本地浏览器验证通过：三个匿名入口均进入独立登录引导页，没有 API 请求或嵌入框；船期覆盖文件实际加载，控制台无错误。

公网浏览器复核也已通过：三个入口均返回 200 并显示公开独立登录引导页，未发出主站 API 请求，控制台无错误。实际点击外链后，新窗口的独立 `/login` 页面返回 200，显示账号密码表单；`opener` 为 null、referrer 为空，没有携带主站身份请求头。只访问登录页，未输入凭据或执行登录。验收浏览器和本地预览服务已关闭。

## 磁盘处理

LP 物理盘为 40 GiB，根分区已占满可用分区范围，没有可直接扩分区的额外空间。

前一轮已清理未使用的 Docker 构建缓存及已核验的重复暂存 JAR，使附件上传恢复。本轮进一步核对 `/srv/oceanscope/.npm/_cacache` 为普通目录且无安装进程、无打开文件占用，清理其中可重新下载的 npm 内容缓存，释放 720,687,104 字节。可用空间从约 1.03 GiB 增至约 1.70 GiB，1 GiB 附件上传保护阈值保持不变。

本次前端容器日志设置 `json-file`，每份上限 10 MB、最多 3 份，已随发布生效。后端、跟踪服务和 MySQL 的相同日志限制已经整理为下次计划重建配置，本轮未应用，避免仅为日志设置重启它们。发布完成后可用空间为 1,808,334,848 字节，约 1.68 GiB。

当前空间仍偏紧，短期清缓存不能代替容量规划。后续应扩容磁盘，并为历史发布版本与备份确定保留策略。`/srv/oceanscope/releases` 约 7.28 GB，本轮全部保留；也未删除业务数据、附件、数据库、备份、浏览器运行包或历史系统日志。未购买扩容或新建定时清理任务。

## 维护入口与证据

- [LP 当前源码](../tmp/shipment-assignment-release-20261211/source/frontend)
- [前端校验报告](../tmp/lp-booking-subsystem-20261211/frontend-validation.json)
- [源码变更](../tmp/lp-booking-subsystem-20261211/frontend.patch)
- [增量包清单](../tmp/lp-booking-subsystem-20261211/payload/frontend/manifest.json)
- [线上发布核验](../tmp/lp-booking-subsystem-20261211/verification.json)
- [本地与公网浏览器验收](../output/playwright/lp-booking-subsystem-20261211/BROWSER-VERIFICATION.md)
- [独立登录页截图](../output/playwright/lp-booking-subsystem-20261211/production-native-login.png)
- [磁盘占用复核](../tmp/role-acceptance-20261211/lp-storage-capacity-review.json)
- [npm 缓存清理核验](../tmp/role-acceptance-20261211/lp-npm-cache-maintenance.json)
- [容量与日志维护方案](../tmp/role-acceptance-20261211/LP-STORAGE-AND-LOGGING-PLAN.md)

新发布目录：`/home/ubuntu/lp-booking-subsystem-20261211`。前端目标镜像：`lp-frontend:20261211-booking-subsystem`。回退命令：`sudo python3 /home/ubuntu/lp-booking-subsystem-20261211/release.py rollback`。之前的票单分配发布备份及回滚镜像继续保留。
