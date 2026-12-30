# LP 开发入口和历史归档

[最新开发日志](../lp-current/docs/packing/CHANGELOG.md) · [本次审查](../lp-current/docs/packing/AUDIT-20261230.md) · [回归手册](../lp-current/docs/packing/REVIEW.md) · [开发记录索引](../lp-current/docs/packing/COMMITS.md) · [离线筛选页](../lp-current/docs/packing/index.html)

直接下载筛选页用浏览器打开。它是本次整理的离线快照。后续记录以 CHANGELOG.md 为准。历史报告只提供索引与摘要，内部文件、备份和原始单据不随仓库发布。

### 本地统一方式

使用 GitHub 主线，核对 [发布清单](../lp-current/release/manifest.json) 与 [构建步骤](../lp-current/README.md)。正式版源文件在 lp-current 目录中。原始旧分支和归档与当前开发区分开存放，避免将不同版本混合构建。

完整克隆会包含历史项目。若只需隐藏早期三个根目录，可在工作区干净、已单独保留本地修改与未跟踪文件的检出中，从仓库根目录运行以下命令。配置只影响当前工作树。

~~~sh
git sparse-checkout set --no-cone '/*' '!/frontend/' '!/backend/' '!/lp-identity-center/'
git sparse-checkout list
~~~

查旧实现可使用 `git show 8f3d36d:frontend/src/workers/packingWorker.js`。需要完整历史时，可在另一个检出目录查看，或在干净工作树执行 `git sparse-checkout disable`。恢复检出不会自动恢复未跟踪文件，需使用本地归档副本。

### 本次复测命令

~~~sh
node lp-current/frontend/scripts/check-packing-history.mjs --full
node lp-current/frontend/scripts/replay-packing-archive.mjs
~~~

每次单独保存到 `lp-current/output/packing-history/`。比对时核对基准版本、柜型、输入、模式、偏载与路径状态，再决定是否有退步。
