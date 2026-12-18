<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, ref, watch } from "vue";
import type { EditorWorkspace } from "../state/useEditorWorkspace";
import { trapFocusKeydown } from "./focusTrap";

const props = defineProps<{ workspace: EditorWorkspace }>();
const panelRef = ref<HTMLElement | null>(null);
const cancelBtnRef = ref<HTMLButtonElement | null>(null);
let previousFocus: HTMLElement | null = null;
let keydownBound = false;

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

function onDocumentKeydown(event: KeyboardEvent): void {
  if (!props.workspace.pendingDiscard.value) {
    return;
  }
  if (event.key === "Escape") {
    event.preventDefault();
    event.stopPropagation();
    props.workspace.cancelDiscard();
    return;
  }
  trapFocusKeydown(event, panelRef.value);
}

function bindDocumentKeydown(): void {
  if (!keydownBound) {
    document.addEventListener("keydown", onDocumentKeydown, true);
    keydownBound = true;
  }
}

function unbindDocumentKeydown(): void {
  if (keydownBound) {
    document.removeEventListener("keydown", onDocumentKeydown, true);
    keydownBound = false;
  }
}

watch(
  () => props.workspace.pendingDiscard.value,
  async (pending, prevPending) => {
    if (pending) {
      if (!prevPending) {
        previousFocus = document.activeElement as HTMLElement | null;
      }
      bindDocumentKeydown();
      await nextTick();
      if (!props.workspace.pendingDiscard.value) {
        return;
      }
      cancelBtnRef.value?.focus();
    } else {
      unbindDocumentKeydown();
      if (previousFocus?.isConnected) {
        previousFocus.focus();
      }
      previousFocus = null;
    }
  },
);

onBeforeUnmount(() => {
  unbindDocumentKeydown();
});
</script>

<template>
  <div v-if="workspace.pendingDiscard.value" class="dialog-backdrop">
    <div
      ref="panelRef"
      class="dialog-panel"
      role="dialog"
      aria-modal="true"
      aria-labelledby="discard-dialog-title"
      aria-describedby="discard-dialog-desc"
      tabindex="-1"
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
