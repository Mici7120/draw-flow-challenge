<script setup lang="ts">
import { nextTick, ref, watch } from "vue";
import type { EditorWorkspace } from "../state/useEditorWorkspace";
import { trapFocusKeydown } from "./focusTrap";

const props = defineProps<{ workspace: EditorWorkspace }>();
const panelRef = ref<HTMLElement | null>(null);
const closeBtnRef = ref<HTMLButtonElement | null>(null);
let previousFocus: HTMLElement | null = null;

const shortcuts: Array<{ keys: string; action: string }> = [
  { keys: "Tab / Shift+Tab", action: "Move focus across toolbar, palette, blocks, and fields" },
  { keys: "] / [", action: "Cycle focus to the next or previous block on the canvas" },
  { keys: "Arrow keys", action: "Nudge focused block by 16 px" },
  { keys: "Shift + Arrow keys", action: "Nudge focused block by 48 px" },
  { keys: "C", action: "Open Connect & Disconnect Ports dialog for the focused block" },
  { keys: "Delete / Backspace", action: "Delete the focused block and its attached wires" },
  { keys: "Ctrl/Cmd + S", action: "Save the current program" },
  { keys: "Ctrl/Cmd + O", action: "Toggle the Saved Programs drawer" },
  { keys: "?", action: "Open or close this keyboard shortcuts reference" },
  { keys: "Escape", action: "Close an open dialog or drawer and return focus" },
];

watch(
  () => props.workspace.isShortcutsOpen.value,
  async (open) => {
    if (open) {
      previousFocus = document.activeElement as HTMLElement | null;
      await nextTick();
      closeBtnRef.value?.focus();
    } else if (previousFocus) {
      previousFocus.focus();
      previousFocus = null;
    }
  },
);

function onKeydown(event: KeyboardEvent): void {
  if (event.key === "Escape") {
    event.preventDefault();
    event.stopPropagation();
    props.workspace.closeShortcuts();
    return;
  }
  trapFocusKeydown(event, panelRef.value);
}
</script>

<template>
  <div v-if="workspace.isShortcutsOpen.value" class="dialog-backdrop" @keydown="onKeydown">
    <div
      ref="panelRef"
      class="dialog-panel"
      role="dialog"
      aria-modal="true"
      aria-labelledby="shortcuts-dialog-title"
    >
      <h2 id="shortcuts-dialog-title" class="dialog-title">Keyboard shortcuts</h2>
      <p class="dialog-intro">
        Canvas shortcuts stay inactive while typing inside a block or program name field.
      </p>
      <dl class="shortcuts-list">
        <div v-for="item in shortcuts" :key="item.keys" class="shortcut-row">
          <dt>
            <kbd class="kbd-badge">{{ item.keys }}</kbd>
          </dt>
          <dd>{{ item.action }}</dd>
        </div>
      </dl>
      <div class="dialog-actions">
        <button
          ref="closeBtnRef"
          type="button"
          class="btn-primary"
          @click="workspace.closeShortcuts()"
        >
          Close
        </button>
      </div>
    </div>
  </div>
</template>

<style scoped>
.dialog-title {
  margin: 0 0 var(--space-2) 0;
  font-size: 1.1rem;
}

.dialog-intro {
  margin: 0 0 var(--space-3) 0;
  font-size: 0.9rem;
  color: var(--color-text-secondary);
}

.shortcuts-list {
  margin: 0;
  display: flex;
  flex-direction: column;
  gap: var(--space-2);
}

.shortcut-row {
  display: grid;
  grid-template-columns: 160px 1fr;
  align-items: center;
  gap: var(--space-2);
  padding: var(--space-1) 0;
  border-bottom: 1px solid var(--color-surface-subtle);
}

.shortcut-row dd {
  margin: 0;
  font-size: 0.9rem;
}

.kbd-badge {
  display: inline-block;
  font-family: var(--font-mono);
  font-size: 0.82rem;
  font-weight: 600;
  padding: 2px 6px;
  border-radius: 4px;
  background: var(--color-surface-subtle);
  border: 1px solid var(--color-border-muted);
  color: var(--color-text-primary);
}
</style>
