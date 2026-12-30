<script setup lang="ts">
withDefaults(
  defineProps<{ title?: string; eyebrow?: string; description?: string; compact?: boolean }>(),
  { title: "", eyebrow: "", description: "", compact: false }
);
</script>
<template>
  <Transition name="workspace-heading" appear>
    <header class="workspace-page-header" :class="{ 'is-compact': compact }">
      <div class="workspace-page-header__copy">
        <p v-if="eyebrow || $slots.eyebrow" class="workspace-page-header__eyebrow">
          <slot name="eyebrow">{{ eyebrow }}</slot>
        </p>
        <component :is="compact ? 'h2' : 'h1'" class="workspace-page-header__title"
          ><slot name="title">{{ title }}</slot></component
        >
        <div v-if="description || $slots.description" class="workspace-page-header__description">
          <slot name="description">{{ description }}</slot>
        </div>
        <div v-if="$slots.meta" class="workspace-page-header__meta"><slot name="meta" /></div>
      </div>
      <div v-if="$slots.actions" class="workspace-page-header__actions">
        <slot name="actions" />
      </div>
    </header>
  </Transition>
</template>
<style scoped>
.workspace-page-header {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: var(--workspace-gap);
  margin-bottom: var(--workspace-gap);
}
.workspace-page-header__copy {
  min-width: 0;
}
.workspace-page-header__eyebrow {
  margin: 0 0 4px;
  color: var(--color-muted);
  font-size: var(--text-caption);
  line-height: 1.5;
  font-family: var(--font-ui);
  font-weight: var(--weight-label);
  letter-spacing: normal;
}
.workspace-page-header__title {
  margin: 0;
  color: var(--color-foreground);
  font-size: var(--text-page-title);
  font-family: var(--font-ui);
  font-weight: var(--weight-heading);
  line-height: 1.45;
  letter-spacing: normal;
  overflow-wrap: anywhere;
}
.workspace-page-header__description {
  max-width: 760px;
  margin: 4px 0 0;
  color: var(--color-muted);
  font-size: var(--text-body);
  line-height: 1.5;
}
.workspace-page-header__meta {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 10px;
  margin-top: 8px;
}
.workspace-page-header__actions {
  display: flex;
  flex: none;
  flex-wrap: wrap;
  align-items: center;
  justify-content: flex-end;
  gap: 10px;
}
.workspace-page-header__actions :deep(.el-button) {
  margin: 0;
}
.is-compact .workspace-page-header__title {
  font-size: var(--text-section-title);
}
.is-compact {
  align-items: center;
  margin-bottom: 12px;
}
.is-compact .workspace-page-header__eyebrow {
  margin-bottom: 4px;
}
@media (max-width: 900px) {
  .workspace-page-header {
    flex-wrap: wrap;
    gap: 12px;
  }
  .workspace-page-header__actions {
    justify-content: flex-start;
  }
}
@media (max-width: 600px) {
  .workspace-page-header {
    margin-bottom: 12px;
  }
  .workspace-page-header__actions {
    width: 100%;
  }
  .workspace-page-header__description {
    font-size: 13px;
  }
}
.workspace-heading-enter-active {
  transition:
    opacity var(--motion-normal) ease,
    transform var(--motion-normal) ease;
}
.workspace-heading-enter-from {
  opacity: 0;
  transform: translateY(6px);
}
@media (prefers-reduced-motion: reduce) {
  .workspace-heading-enter-active {
    transition: opacity 80ms linear;
  }
  .workspace-heading-enter-from {
    transform: none;
  }
}
</style>
