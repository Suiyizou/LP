const zh = {
  booking: "订舱平台", workspace: "客户工作台", customer: "客户", permissions:"用户授权",
  bookingConsent: "点击即向 Auto-booking 共享平台、账号标识、用户名、姓名、邮箱、角色和业务归属。",
  bookingAuthorize: "进入订舱平台",
  noAccess: "当前账号还没有业务权限", askAdmin: "如需开通功能，请联系管理员。",
  goBooking: "订舱查价", openBooking: "查询运价，查看本企业询价记录。",
  profile: "个人信息",
  switch: "切换账号", logout: "退出统一登录", home: "返回我的工作台",
  retry: "重试", login: "重新登录", public: "返回官网",
  401: "登录已过期", 403: "当前账号无法访问此页面",
  409: "此标签页的登录状态已失效", 503: "暂时无法核实登录状态",
  hint401: "请重新登录后继续。系统不会自动提交之前的操作。",
  hint403: "请返回您有权使用的工作台，或切换到其他账号。",
  hint409: "浏览器已退出或切换账号。请重新打开工作台，确认当前身份。",
  hint503: "认证服务暂时不可用。已暂停业务操作，请稍后重试。",
  notEnabled: "当前企业尚未开通订舱。您仍可使用其他已授权的 LP 功能。",
  connecting: "正在前往统一认证中心…"
};
const en = {
  booking: "Booking", workspace: "Customer workspace", customer: "Customer", permissions:"User access",
  bookingConsent: "Click to share your platform, account ID, username, name, email, role and business affiliation with Auto-booking.",
  bookingAuthorize: "Open Auto-booking",
  noAccess: "This account has no active services", askAdmin: "Contact your administrator to request access.",
  goBooking: "Rate inquiries", openBooking: "Request rates and view your company's inquiries.",
  profile: "Personal information",
  switch: "Switch account", logout: "Sign out of LP", home: "Return to my workspace",
  retry: "Retry", login: "Sign in again", public: "Return to website",
  401: "Your session has expired", 403: "Access denied",
  409: "This tab is no longer active", 503: "Unable to verify your session",
  hint401: "Sign in to continue. Previous actions will not be submitted automatically.",
  hint403: "Return to your workspace or switch to an account with access.",
  hint409: "The account changed or signed out in this browser. Reopen the workspace to verify your account.",
  hint503: "Authentication is temporarily unavailable. Operations have been paused. Try again later.",
  notEnabled: "Booking is disabled for your company. Other authorized LP services remain available.",
  connecting: "Opening the identity center…"
};
export function identityText(key, locale) {
  return (String(locale).startsWith("en") ? en : zh)[key] || String(key);
}
