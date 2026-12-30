import { getSailingScheduleCopy } from "./sailingScheduleMessages.js";
import { sailingScheduleResultMessages } from "./sailingScheduleResultMessages.js";

const extras = {
  "zh-CN": {
    denied: "当前账号无船期查询权限。",
    pending: "船司仍在返回数据，稍后点击「更新结果」。",
    update: "更新结果",
    shortlist: (shown, total) => "已显示 " + shown + " / " + total + " 条",
    more: "查看更多",
    changed: "船期已更新，请重新查询。",
  },
  "en-US": {
    denied: "This account does not have access to sailing schedules.",
    pending: "Carrier responses are pending. Select Update results in a moment.",
    update: "Update results",
    shortlist: (shown, total) => "Showing " + shown + " of " + total,
    more: "Show more",
    changed: "Schedules have changed. Please search again.",
  },
};

export function sailingCopy(locale) {
  const key = locale === "en-US" ? "en-US" : "zh-CN";
  return { ...sailingScheduleResultMessages[key], ...getSailingScheduleCopy(key), ...extras[key] };
}

// Resolve only explicit port pairs locally. The message itself never goes to port or schedule services.
const ports = [
  ["CNSHA", "上海", "Shanghai"], ["CNNGB", "宁波", "Ningbo"], ["CNTAO", "青岛", "Qingdao"],
  ["CNYTN", "盐田", "Yantian"], ["CNSHK", "蛇口", "Shekou"], ["CNXMN", "厦门", "Xiamen"],
  ["CNTXG", "天津新港", "Xingang"], ["CNDLC", "大连", "Dalian"], ["HKHKG", "香港", "Hong Kong"],
  ["DEHAM", "汉堡", "Hamburg"], ["NLRTM", "鹿特丹", "Rotterdam"], ["BEANR", "安特卫普", "Antwerp"],
  ["GBFXT", "费利克斯托", "Felixstowe"], ["USLAX", "洛杉矶", "Los Angeles"], ["USLGB", "长滩", "Long Beach"],
  ["USNYC", "纽约", "New York"], ["SGSIN", "新加坡", "Singapore"], ["KRPUS", "釜山", "Busan"],
  ["JPTYO", "东京", "Tokyo"], ["AEJEA", "杰贝阿里", "Jebel Ali"], ["AUSYD", "悉尼", "Sydney"]
];
export function sailingRouteFrom(text) {
  const options = new Map();
  for (const [id, nameZh, name] of ports) {
    for (const alias of [id, nameZh, name]) options.set(alias.toUpperCase(), { id, code: id, nameZh, name });
  }
  const names = [...options.keys()].join("|");
  const matches = [...text.toUpperCase().matchAll(new RegExp(names, "g"))];
  if (matches.length !== 2) return [];
  const [a, b] = matches;
  const between = text.slice(a.index + a[0].length, b.index).trim();
  if (!/^(?:港\s*)?(?:出发\s*)?(?:到达?|至|去|发往|前往|开往|→|[-–—]+>?|to|[,，、 ]*目的港[：:]?)\s*$/i.test(between)) return [];
  return [options.get(a[0]), options.get(b[0])];
}

export function sailingDirectOnly(text) {
  return /直达|直航|不(?:要|接受)?中转|\bdirect\b/i.test(text)
    && !/不限|不要求|非直|不必|不需要|不要直|no direct/i.test(text);
}

