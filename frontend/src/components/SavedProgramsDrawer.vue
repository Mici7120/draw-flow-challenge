<script setup lang="ts">
import { nextTick, ref, watch } from "vue";
import type { EditorWorkspace } from "../state/useEditorWorkspace";

const props = defineProps<{ workspace: EditorWorkspace }>();
const closeBtnRef = ref<HTMLButtonElement | null>(null);
let previousFocus: HTMLElement | null = null;

watch(
  () => props.workspace.isDrawerOpen.value,
  async (open, prevOpen) => {
    if (open) {
      if (!prevOpen) {
        previousFocus = document.activeElement as HTMLElement | null;
      }
      await nextTick();
      if (!props.workspace.isDrawerOpen.value) {
        return;
      }
      closeBtnRef.value?.focus();
    } else {
      if (previousFocus?.isConnected) {
        previousFocus.focus();
      }
      previousFocus = null;
    }
  },
);

function formatTimestamp(iso: string): string {
  const dt = new Date(iso);
  if (Number.isNaN(dt.getTime())) {
    return iso;
  }
  return dt.toLocaleString(undefined, {
    year: "numeric",
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function onKeydown(event: KeyboardEvent): void {
  if (event.key === "Escape") {
    event.stopPropagation();
    props.workspace.closeDrawer();
  }
}
</script>

<template>
  <aside
    v-if="workspace.isDrawerOpen.value"
    id="saved-programs-drawer"
    class="saved-drawer"
    aria-label="Saved programs"
    @keydown="onKeydown"
  >
    <div class="drawer-header">
      <h2 class="drawer-title">Saved Programs</h2>
      <div class="drawer-controls">
        <button
          type="button"
          :disabled="workspace.isLoadingList.value"
          @click="workspace.refreshSavedPrograms()"
        >
          Refresh
        </button>
        <button
          ref="closeBtnRef"
          type="button"
          aria-label="Close Saved Programs"
          @click="workspace.closeDrawer()"
        >
          Close
        </button>
      </div>
    </div>

    <p v-if="workspace.isLoadingList.value" class="drawer-status" role="status">
      Loading saved programs…
    </p>

    <p v-else-if="workspace.savedPrograms.value.length === 0" class="drawer-empty">
      No saved programs yet. Name your program and click Save to store your first draft.
    </p>

    <ul v-else class="saved-list">
      <li v-for="item in workspace.savedPrograms.value" :key="item.id">
        <button
          type="button"
          class="saved-item-btn"
          :aria-current="workspace.programId.value === item.id ? 'true' : undefined"
          :disabled="workspace.isBusy.value"
          @click="workspace.requestLoadProgram(item.id)"
        >
          <span class="saved-item-name">{{ item.name }}</span>
          <span class="saved-item-time">Updated {{ formatTimestamp(item.updated_at) }}</span>
        </button>
      </li>
    </ul>
  </aside>
</template>

<style scoped>
.saved-drawer {
  width: 290px;
  flex-shrink: 0;
  background: var(--color-surface);
  border-left: 2px solid var(--color-border);
  padding: var(--space-3);
  overflow-y: auto;
  display: flex;
  flex-direction: column;
  gap: var(--space-3);
}

.drawer-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-2);
}

.drawer-title {
  margin: 0;
  font-size: 1rem;
  font-weight: 700;
}

.drawer-controls {
  display: inline-flex;
  gap: var(--space-1);
}

.drawer-status,
.drawer-empty {
  margin: 0;
  font-size: 0.9rem;
  color: var(--color-text-secondary);
}

.saved-list {
  list-style: none;
  margin: 0;
  padding: 0;
  display: flex;
  flex-direction: column;
  gap: var(--space-2);
}

.saved-item-btn {
  width: 100%;
  flex-direction: column;
  align-items: flex-start;
  text-align: left;
  padding: var(--space-2) var(--space-3);
}

.saved-item-btn[aria-current="true"] {
  border: 2px solid var(--color-accent);
  background: var(--color-surface-subtle);
}

.saved-item-name {
  font-weight: 600;
  color: var(--color-text-primary);
}

.saved-item-time {
  font-size: 0.8rem;
  color: var(--color-text-secondary);
}
</style>
