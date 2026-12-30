# LP 数字孪生

正式版使用主系统会话和正在查看的装箱方案。旧 HTML 入口引导到工作台，旧影片与 pack-plan.json 仅保留作历史素材。

- 航线视图从票单管理进入。按当前角色、过滤条件和服务端页码读取，每页至多 100 票。时间推算为示意进度。
- 装箱视图从装箱结果进入。物理坐标、柜号、门端、逐件顺序和配重均来自当前方案，装卸受阻时只显示静态画面。可在支持 WebCodecs 的浏览器中导出 WebM。
- 工作目录中的集成源码在 lp-current/frontend/src/features/twin。重新构建时使用同一版 frontend，不使用旧的 public 静态页作为业务接口。

## 离线验证

在独立输出目录运行 twin-module/pipeline 下的脚本。LP_SRC 可显式指定当前 frontend 的绝对路径，FFMPEG 指定编码器。脚本按顺序运行 pack-real.mjs、export-plan.mjs 和 render-packing-video.mjs。多柜方案用 --box 1、--box 2 分开渲染。Blender 脚本的 --plan 指向 realdata/pack-plan-1.json 等单柜文件。浏览器与 Blender 都使用主系统给出的步骤，未经校验的旧版文件需要重新导出。

从仓库根目录运行下面的命令。先在 lp-current/frontend 安装锁定依赖。前两步只需 Node.js，最后一步另需 Chrome 和 FFmpeg。

```sh
node twin-module/pipeline/pack-real.mjs mixed-50
node twin-module/pipeline/export-plan.mjs
npm ci --prefix twin-module/pipeline
node twin-module/pipeline/render-packing-video.mjs --box 1 --speed 4
```

examples.json 包含 26 份合成输入。更换案例后先重新计算，再导出。realdata 和 out 仅保存本次离线运行的结果。
