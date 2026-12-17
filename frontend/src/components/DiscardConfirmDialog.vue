<script setup lang="ts">
import { computed, nextTick, ref, watch } from "vue";
import type { EditorWorkspace } from "../state/useEditorWorkspace";
import { trapFocusKeydown } from "./focusTrap";

const props = defineProps<{ workspace: EditorWorkspace }>();
const panelRef = ref<HTMLElement | null>(null);
const cancelBtnRef = ref<HTMLButtonElement | null>(null);
let previousFocus: HTMLElement | null = null;

const description = computed(() => {
  const pending = props.workspace.pendingDiscard.value;
  if (!pending) {
    return "";
  }
  if (pending.kind === "new") {
    return "Starting a new program will discard your unsaved edits on the canvas.";
  }
  const targetName = pending.programName ? `"${pending.programName}"` : "the selected program";
  return `Loading ${targetName} will discard your unsaved edits on the canvas.`;
});

watch(
  () => props.workspace.pendingDiscard.value,
  async (pending) => {
    if (pending) {
      previousFocus = document.activeElement as HTMLElement | null;
      await nextTick();
      cancelBtnRef.value?.focus();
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
    props.workspace.cancelDiscard();
    return;
  }
  trapFocusKeydown(event, panelRef.value);
}
</script>

<template>
  <div v-if="workspace.pendingDiscard.value" class="dialog-backdrop" @keydown="onKeydown">
    <div
      ref="panelRef"
      class="dialog-panel"
      role="dialog"
      aria-modal="true"
      aria-labelledby="discard-dialog-title"
      aria-describedby="discard-dialog-desc"
    >
      <h2 id="discard-dialog-title" class="dialog-title">Discard unsaved changes?</h2>
      <p id="discard-dialog-desc" class="dialog-body">{{ description }}</p>
      <div class="dialog-actions">
        <button ref="cancelBtnRef" type="button" @click="workspace.cancelDiscard()">Cancel</button>
        <button
          type="button"
          class="btn-danger"
          :disabled="workspace.isBusy.value"
          @click="workspace.confirmDiscard()"
        >
          Discard changes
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

.dialog-body {
  margin: 0;
  color: var(--color-text-secondary);
}
</style>
