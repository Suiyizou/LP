export const zh = {
  manageAccount: "管理账号", selected: "仅显示选中账号", showAll: "查看全部账号",
  title: "角色与用户", users: "用户账号", staff: "员工（含海外代理）", grants: "角色权限", refresh: "刷新", create: "新增用户",
  ADMIN: "管理员", BUSINESS: "内部业务员", OVERSEA_AGENT: "海外代理", CUSTOMER: "客户",
  ACTIVE: "启用", DISABLED: "停用", username: "账号", name: "姓名", role: "角色", status: "状态",
  relation: "关联客户 / 代理", operations: "操作", edit: "编辑", assign: "分配角色", reset: "重置密码",
  remove: "删除账号", more: "更多", me: "本人", allRoles: "全部角色", internal: "内部用户",
  allStatus: "全部状态", search: "搜索账号、姓名、客户或代理", clear: "重置", empty: "没有符合条件的用户",
  failed: "部分账号未能加载，请刷新重试。", total: "共", unit: "名用户", confirm: "确认", cancel: "取消",
  editUser: "编辑用户", save: "保存更改", code: "客户编码", type: "客户类型",
  SHIPPER: "发货人", CONSIGNEE: "收货人", optional: "选填", pass: "初始密码", repeat: "确认密码",
  customerRule: "至少 6 位（最多 128 位），数字、字母或符号均可",
  rule: "至少 6 位（最多 128 位），数字、字母或符号均可", accountHint: "请输入登录账号", nameHint: "请输入姓名或企业名称",
  roleHint: "内部账号可在管理员与内部业务员之间调整。", fixed: "该账号类型固定，无法跨类型分配角色。",
  self: "当前账号只能修改姓名。", activeHint: "新账号创建后默认启用。", adminHint: "管理员可访问全部业务模块和系统管理。",
  roles: "角色列表", module: "业务模块", scope: "访问范围", access: "允许访问", target: "授权账号",
  activeAgents: "仅显示启用的海外代理", agentScope: "关联客户", agentHint: "海外代理使用员工账号登录，只能查看当前关联客户已发布的票单。",
  byAccount: "按账号授权", readOnly: "只读", noAccount: "该角色暂无账号", select: "搜索或选择账号",
  linked: "关联客户数", permission: "权限", saved: "用户信息已保存", changed: "账号状态已更新"
};
export const en = {
  manageAccount: "Manage account", selected: "Selected account only", showAll: "All accounts",
  title: "Roles & users", users: "User accounts", staff: "Staff incl. agents", grants: "Role permissions", refresh: "Refresh", create: "Add user",
  ADMIN: "Administrator", BUSINESS: "Sales staff", OVERSEA_AGENT: "Overseas agent", CUSTOMER: "Customer",
  ACTIVE: "Active", DISABLED: "Disabled", username: "Account", name: "Name", role: "Role", status: "Status",
  relation: "Customers / agents", operations: "Actions", edit: "Edit", assign: "Assign role", reset: "Reset password",
  remove: "Delete account", more: "More", me: "You", allRoles: "All roles", internal: "Internal users",
  allStatus: "All statuses", search: "Search accounts, names or clients", clear: "Reset", empty: "No matching users",
  failed: "Some accounts failed to load. Please refresh.", total: "Total", unit: "users", confirm: "Confirm", cancel: "Cancel",
  editUser: "Edit user", save: "Save changes", code: "Customer code", type: "Customer type",
  SHIPPER: "Shipper", CONSIGNEE: "Consignee", optional: "Optional", pass: "Initial password", repeat: "Confirm password",
  customerRule: "At least 6 characters (max 128); letters, numbers or symbols are fine",
  rule: "At least 6 characters (max 128); letters, numbers or symbols are fine", accountHint: "Login name", nameHint: "Person or company name",
  roleHint: "Internal accounts can switch between administrator and sales staff.", fixed: "This account type is fixed.",
  self: "You can only change your own name here.", activeHint: "New accounts are active by default.", adminHint: "Administrators have full business and system access.",
  roles: "Roles", module: "Service", scope: "Scope", access: "Access", target: "Account",
  activeAgents: "Active overseas agents only", agentScope: "Assigned customers", agentHint: "Overseas agents sign in as employees and can only read published shipments of currently assigned customers.",
  byAccount: "Per account", readOnly: "Read only", noAccount: "No accounts with this role", select: "Find an account",
  linked: "Assigned customers", permission: "Access", saved: "Account saved", changed: "Account status updated"
};
export const permissionMessages = {
  zh: {
    disabled:"已停用", granted:"已开通", allOn:"全选", allOff:"清空", reset:"撤销更改", save:"保存权限",
    saving:"保存中…",
    fixed:"管理员拥有全部业务及系统管理权限，无法在此修改。", inactive:"账号已停用，保存授权不会启用账号。",
    company:"关联客户", unchanged:"尚未保存", saved:"权限已保存。", conflict:"其他管理员已修改该账号，已重新读取最新权限。请核对后再编辑。",
    failed:"暂时无法读取用户权限，请重试。", rejected:"保存失败，请检查权限后重试。", invalid:"数据不完整，请刷新后重试。",
    saveNone:"该账号将无法进入任何业务模块。确认清空所有业务权限？", discard:"还有更改未保存，确定放弃吗？",
    note:"授权仅控制模块入口和访问权限，客户及票单的数据范围保持不变。", noRights:"未分配业务权限",
    labels:{schedules:"船期查询",forecast:"航运预测",tracking:"运输跟踪",packing:"海运装箱",rail:"铁路装箱",business:"业务协同",booking:"订舱平台"},
    hints:{schedules:"港口、航线与船期",forecast:"行情、趋势与研究报告",tracking:"运单查询与跟踪任务",packing:"货物清单、导入与配载",rail:"配载预检与装箱方案",business:"客户、票单与交接",booking:"进入独立订舱系统"},
    shipments:"我的票单", assigned:"查看已分配给我的票单"
  },
  en: {
    disabled:"Disabled", granted:"Enabled", allOn:"Select all", allOff:"Clear all", reset:"Discard", save:"Save changes",
    saving:"Saving…",
    fixed:"Administrators have full service and system access. Their permissions are fixed.",inactive:"This account is disabled. Saving will not reactivate it.",
    company:"Assigned customers",unchanged:"Unsaved changes",saved:"Access updated.",conflict:"Another administrator changed this account. Review the latest permissions before editing.",
    failed:"Unable to load permissions. Try again.",rejected:"Could not save these permissions. Check the selection and try again.",invalid:"Incomplete account information. Refresh and try again.",
    saveNone:"This account will lose access to all services. Clear all permissions?",discard:"Discard unsaved changes?",
    note:"Changes affect service access only. Existing customer and shipment assignments stay in place.",noRights:"No services enabled",
    labels:{schedules:"Sailing schedules",forecast:"Freight forecast",tracking:"Shipment tracking",packing:"Ocean loading",rail:"Rail loading",business:"Business operations",booking:"Booking"},
    hints:{schedules:"Ports, routes and schedules",forecast:"Rates, trends and research",tracking:"Shipment queries and tasks",packing:"Cargo lists, imports and planning",rail:"Load checks and packing plans",business:"Customers, shipments and transfers",booking:"Open the booking platform"},
    shipments:"My shipments",assigned:"View assigned shipments"
  }
};
export const userPage = {
  label: zh.title, description: "用户账号与模块权限", title: zh.title,
  subtitle: "管理用户账号、角色和模块权限。"
};
