import { createApp, h } from 'vue'
import { createRouter, createWebHistory, RouterView } from 'vue-router'
import Page from './PublicRail.vue'
const router = createRouter({
  history: createWebHistory(import.meta.env.BASE_URL),
  routes: [{ path: '/', alias: '/index.html', component: Page }]
})
createApp({ render: () => h(RouterView) }).use(router).mount('#rail-app')

