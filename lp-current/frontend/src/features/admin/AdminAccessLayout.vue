<script setup>
import { Refresh, User, Key } from "@element-plus/icons-vue";
import { accessCopy as c } from "./adminAccessCopy.js";

defineProps({ busy: Boolean });
defineEmits(["refresh"]);
</script>

<template>
  <section class="access-page" data-i18n-ignore :aria-busy="busy">
    <header class="access-heading">
      <h1>{{ c.title }}</h1>
      <div class="access-tools">
        <el-button :icon="Refresh" :disabled="busy" @click="$emit('refresh')">{{ c.refresh }}</el-button>
        <slot name="actions" />
      </div>
    </header>
    <div class="access-body">
      <nav class="access-tabs" :aria-label="c.title">
        <RouterLink :to="{name:'admin-users'}"><el-icon><User /></el-icon>{{ c.users }}</RouterLink>
        <RouterLink :to="{name:'admin-permissions'}"><el-icon><Key /></el-icon>{{ c.grants }}</RouterLink>
      </nav>
      <slot />
    </div>
  </section>
</template>

<style src="./adminAccessStyles.css"></style>
