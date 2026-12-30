<script setup lang="ts">
import { computed } from "vue";
import { useWorkspaceContext, workspaceSessionKey } from "../../workspaceContext";
import CopilotDesk from "../../../features/businessAssistant/CopilotDesk.vue";

// The LP shell can keep this route mounted while changing the workspace identity.
const { user } = useWorkspaceContext();
const session = computed(() => workspaceSessionKey(user.value));
defineOptions({inheritAttrs:false});
</script>

<template>
  <CopilotDesk v-if="session" :key="session" />
</template>
