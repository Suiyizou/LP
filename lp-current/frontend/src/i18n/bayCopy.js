const zh = {
  title:"进箱演示", map:"俯视顺序图", scene:"三维演示", fromLeft:"左端进箱 →", fromRight:"← 右端进箱",
  preview:"橙色为当前件 · 轨迹示意", locate:"起升空间待复核，仅标注落位",
  play:"▶ 播放",pause:"Ⅱ 暂停",start:"回到开头", replay:"重播", settled:"已放稳",speed:"播放速度",side:"侧视",iso:"轴测"
};
const en = {
  title:"Loading preview", map:"Top view", scene:"3D preview", fromLeft:"Left entry →", fromRight:"← Right entry",
  preview:"Current piece in amber · Illustrative path", locate:"Lift clearance needs review. Position only.",
  play:"▶ Play",pause:"Ⅱ Pause",start:"Start over",replay:"Replay",settled:"Placed",speed:"Playback speed",side:"Side view",iso:"Isometric"
};
export const bayCopy = locale => locale === "en-US" ? en : zh;
