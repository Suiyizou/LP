export const newClientCopy = {
  zh: {
    title:"新建客户", edit:"填写资料", check:"复核资料", done:"客户已创建并回读核验", loading:"正在创建…", cancelled:"已取消，未提交变更。",
    identity:"仅创建客户账号。客户查看票单前，还需分配并发布相应票单。",
    privacy:"请在专用密码框中输入初始密码，勿发送到对话中。",
    name:"客户名称", login:"登录名", code:"客户码", role:"客户身份", roleShipper:"发货人", roleConsignee:"收货人",
    password:"初始密码", passwordHint:"至少 6 位即可，数字、字母或符号均可", email:"联系邮箱（可选）", remark:"备注（可选）",
    codeHint:"6–10 位，字母、数字或 . _ -", userHint:"2–64 位，不含空格", filled:"已填写，不显示密码",
    review:"复核客户资料", confirm:"确认创建客户", back:"返回修改", clear:"清空",
    checked:"已核对客户身份、姓名、登录名和客户码", reminder:"请通过安全渠道单独交付初始密码。", open:"查看客户列表",
    badName:"客户名称须为 2–80 字。", badUsername:"登录名须为 2–64 位字母、数字、点、下划线或连字符。",
    badCode:"客户码须为 6–10 位英文字母、数字、点、下划线或连字符。", badRole:"请选择发货人或收货人。",
    badPassword:"初始密码至少 6 位即可（最多 128 位），不能全是空格。", badRemark:"备注上限为 500 字。",
    exposed:"初始密码不得出现在其他字段中。", badEmail:"请核对联系邮箱。", denied:"当前会话无权创建客户。",
    changed:"资料有变化，请重新复核。", busy:"正在处理同一账号或客户码。", conflict:"登录名或客户码已存在。请修改后重新填写密码。",
    rejected:"资料未通过校验，请核对后重新填写密码。", unknown:"无法核实创建结果。请先到客户列表核实，避免重复创建。"
  },
  en: {
    title:"New customer", edit:"Customer details", check:"Review", done:"Customer created and verified", loading:"Creating…", cancelled:"Cancelled before submission.",
    identity:"This creates an account only. Assign and publish shipments separately for the customer to see them.",
    privacy:"Enter the initial password in the password field only. Keep it out of the conversation.",
    name:"Customer name", login:"Username", code:"Customer code", role:"Customer role", roleShipper:"Shipper", roleConsignee:"Consignee",
    password:"Initial password", passwordHint:"At least 6 characters; letters, numbers or symbols are fine", email:"Contact email (optional)", remark:"Notes (optional)",
    codeHint:"6–10 letters, digits or . _ -", userHint:"2–64 characters without spaces", filled:"Entered and hidden",
    review:"Review details", confirm:"Confirm creation", back:"Back to edit", clear:"Clear",
    checked:"I checked the role, name, username and customer code", reminder:"Share the initial password separately over a secure channel.", open:"View customers",
    badName:"Enter a customer name of 2–80 characters.", badUsername:"Use 2–64 letters, digits, dots, underscores or hyphens for the username.",
    badCode:"Use 6–10 English letters, digits, dots, underscores or hyphens for the customer code.", badRole:"Choose Shipper or Consignee.",
    badPassword:"Use at least 6 characters (up to 128); spaces-only is not allowed.", badRemark:"Notes cannot exceed 500 characters.",
    exposed:"Do not enter the initial password in other fields.", badEmail:"Check the contact email.", denied:"This session cannot create customers.",
    changed:"The details changed. Review them again.", busy:"The account or code is already being processed.", conflict:"The username or customer code is in use. Update it and enter the password again.",
    rejected:"Check the form details and re-enter the password.", unknown:"Creation could not be confirmed. Check the customer list before trying again."
  }
};
