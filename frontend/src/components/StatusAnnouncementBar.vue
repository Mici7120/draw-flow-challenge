<script setup lang="ts">
import type { EditorWorkspace } from "../state/useEditorWorkspace";

defineProps<{ workspace: EditorWorkspace }>();
</script>

<template>
  <div class="status-region">
    <div v-if="workspace.bannerError.value" class="error-banner" role="alert">
      <span class="error-banner-text">
        <span aria-hidden="true">⚠</span> {{ workspace.bannerError.value.message }}
      </span>
      <div class="error-banner-actions">
        <button
          v-if="workspace.bannerError.value.canRetry"
          type="button"
          class="btn-primary"
          :disabled="workspace.isBusy.value"
          @click="workspace.retryBannerAction()"
        >
          Retry
        </button>
        <button type="button" aria-label="Dismiss error" @click="workspace.dismissBannerError()">
          Dismiss
        </button>
      </div>
    </div>

    <div class="status-bar">
      <span class="status-label">Status:</span>
      <span
        v-if="
          workspace.announcementPriority.value === 'assertive' &&
          workspace.liveAnnouncement.value !== workspace.bannerError.value?.message
        "
        class="status-text status-text--alert"
        role="alert"
        aria-live="assertive"
      >
        {{ workspace.liveAnnouncement.value }}
      </span>
      <span v-else class="status-text" role="status" aria-live="polite">
        {{
          workspace.bannerError.value &&
          workspace.liveAnnouncement.value === workspace.bannerError.value.message
            ? "Action required — see error banner above."
            : workspace.liveAnnouncement.value || "Ready."
        }}
      </span>
    </div>
  </div>
</template>

<style scoped>
.status-region {
  display: flex;
  flex-direction: column;
  border-top: 2px solid var(--color-border);
  background: var(--color-surface);
}

.error-banner {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-2);
  padding: var(--space-2) var(--space-4);
  background: var(--color-danger-bg);
  color: var(--color-danger);
  border-bottom: 2px solid var(--color-danger);
  font-weight: 600;
}

.error-banner-actions {
  display: inline-flex;
  gap: var(--space-2);
}

.status-bar {
  display: flex;
  align-items: center;
  gap: var(--space-2);
  padding: var(--space-2) var(--space-4);
  font-size: 0.9rem;
  color: var(--color-text-secondary);
}

.status-label {
  font-weight: 700;
  color: var(--color-text-primary);
}

.status-text--alert {
  color: var(--color-danger);
  font-weight: 600;
}
</style>
