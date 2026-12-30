import { computed } from "vue";
import { currentLocale } from "../../i18n";

import { zh, en } from "../../i18n/adminAccessMessages.js";
export const accessCopy = computed(() => currentLocale.value === "en-US" ? en : zh);
export const roleKeys = ["ADMIN", "BUSINESS", "OVERSEA_AGENT", "CUSTOMER"];
