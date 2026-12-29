export function railEntryText(locale) {
  return locale === "en-US"
    ? {
        title: "Rail load planning",
        description: "Plan the load and check lateral offset and front-to-rear weight difference.",
        transfer: "Copy to rail planner",
        copyHint: "Copy all current handling units without changing the sea load plan.",
        failed: "Unable to copy the cargo. Check your sign-in and try again."
      }
    : {
        title: "铁路装箱",
        description: "编排货物，校核左右重心偏移与前后重量差。",
        transfer: "转到铁路装箱",
        copyHint: "复制当前全部装载单元，保留原海运装箱方案。",
        failed: "货物未转交，请确认当前登录账号后重试。"
      };
}
