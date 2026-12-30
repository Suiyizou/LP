export function forecastCopy(locale) {
  return locale === "en-US"
    ? {
        title: "Freight Forecast",
        summary: "Compare container and dry bulk rates and review the market outlook.",
        action: "View forecast",
        href: "/forecast/?lang=en"
      }
    : {
        title: "航运预测",
        summary: "对比集装箱与干散货运价走势，查看航线行情和市场研报。",
        action: "查看预测",
        href: "/forecast/?lang=zh"
      };
}
