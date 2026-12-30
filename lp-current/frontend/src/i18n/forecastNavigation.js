export function forecastNavigation(locale) {
  return locale === "en-US"
    ? { title: "Freight Forecast", href: "/forecast/?lang=en" }
    : { title: "航运预测", href: "/forecast/?lang=zh" };
}
