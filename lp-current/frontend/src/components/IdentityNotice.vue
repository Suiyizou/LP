<script setup>
import { currentLocale } from "../i18n";
import { identityText } from "../i18n/identityMessages.js";
import { identityAction, startIdentity } from "../services/identityCenter.js";
import LanguageSwitcher from "./LanguageSwitcher.vue";
defineProps({ issue: { type: Object, required: true } });
const copy = key => identityText(key, currentLocale.value);
const retry = () => window.location.reload();
</script>
<template>
  <main class="identity-notice" :class="{ 'session-changed': issue.status === 409 }"
    :data-status="issue.status" data-i18n-ignore>
    <section>
      <header>
        <img src="/brand/logistics-plus-tagline.png" alt="Logistics Plus" width="175" />
        <LanguageSwitcher />
      </header>
      <h1 v-if="issue.detail === 'connecting'" role="status">{{ copy('connecting') }}</h1>
      <template v-else>
        <h1 role="alert">{{ copy(issue.status) }}</h1>
        <p>{{ copy(issue.detail || 'hint' + issue.status) }}</p>
        <nav>
          <button v-if="issue.status === 503" class="identity-retry" @click="retry">{{ copy('retry') }}</button>
          <button v-else-if="issue.status === 401" class="identity-retry" @click="startIdentity">{{ copy('login') }}</button>
          <a v-else href="/workbenches" class="identity-home">{{ copy('home') }}</a>
          <button v-if="issue.status === 403" class="identity-switch" @click="identityAction('switch')">{{ copy('switch') }}</button>
          <a v-else href="/">{{ copy('public') }}</a>
        </nav>
      </template>
    </section>
  </main>
</template>
<style scoped>
.identity-notice { min-height: 100vh; max-width: none; margin: 0; display: grid; place-items: center;
  padding: 24px; font: 400 15px/1.7 var(--font-ui); background: #f2f5fa; color: #163556; }
section { width: min(100%, 500px); padding: clamp(20px, 5vw, 38px); border: 1px solid #dfe6ef;
  background: white; border-radius: 12px; box-shadow: 0 12px 44px #2037530e; }
header, nav { display: flex; gap: 12px; align-items: center; justify-content: space-between; flex-wrap: wrap; }
img { max-width: 72%; }
h1 { margin: 30px 0 10px; line-height: 1.4; font-size: 23px; }
p { color: #536980; margin: 0 0 24px; }
nav { justify-content: start; }
nav a, nav button { background: white; border: 1px solid #cfdae7; border-radius: 7px; text-decoration: none;
  display: inline-flex; align-items: center; padding: 8px 16px; cursor: pointer; color: #16406a; font: inherit; }
nav :first-child { background: #17518a; color: white; border-color: #17518a; }
</style>
