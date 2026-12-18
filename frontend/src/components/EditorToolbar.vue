<script setup lang="ts">
import { computed, nextTick, ref } from "vue";
import type { EditorWorkspace } from "../state/useEditorWorkspace";

const props = defineProps<{ workspace: EditorWorkspace }>();
const emit = defineEmits<{ (e: "focus-block", blockId: string): void }>();
const nameInputRef = ref<HTMLInputElement | null>(null);
const codeToggleRef = ref<HTMLButtonElement | null>(null);
const isSaving = ref(false);

const zoomPercent = computed(() => `${Math.round(props.workspace.zoom.value * 100)}%`);

function focusNameInput(): void {
  nameInputRef.value?.focus();
}

function focusCodeToggle(): void {
  codeToggleRef.value?.focus();
}

function onNameInput(event: Event): void {
  const target = event.target as HTMLInputElement;
  props.workspace.setProgramName(target.value);
}

async function handleSave(): Promise<void> {
  isSaving.value = true;
  try {
    const ok = await props.workspace.saveProgram();
    if (!ok && props.workspace.nameError.value) {
      await nextTick();
      focusNameInput();
    }
  } finally {
    isSaving.value = false;
  }
}

async function handleSaveAsNew(): Promise<void> {
  isSaving.value = true;
  try {
    const ok = await props.workspace.saveAsNewProgram();
    if (!ok && props.workspace.nameError.value) {
      await nextTick();
      focusNameInput();
    }
  } finally {
    isSaving.value = false;
  }
}

async function handleRun(): Promise<void> {
  const res = await props.workspace.runProgram();
  if (res === null && props.workspace.highlightedBlockIds.value[0]) {
    emit("focus-block", props.workspace.highlightedBlockIds.value[0]);
  }
}

defineExpose({ focusNameInput, focusCodeToggle });
</script>

<template>
  <header class="editor-toolbar">
    <div class="toolbar-brand">
      <h1 class="toolbar-title">DrawFlow <span class="sr-only">Visual Program Editor</span></h1>
    </div>

    <div class="toolbar-name-group">
      <label class="sr-only" for="program-name-input">Program Name</label>
      <input
        id="program-name-input"
        ref="nameInputRef"
        type="text"
        class="program-name-input"
        placeholder="Untitled program name"
        :value="workspace.programName.value"
        :aria-invalid="workspace.nameError.value ? 'true' : 'false'"
        :aria-describedby="workspace.nameError.value ? 'program-name-error' : undefined"
        @input="onNameInput"
      />
      <span
        v-if="workspace.isDirty.value"
        class="unsaved-badge"
        role="status"
        aria-label="Unsaved changes"
      >
        <span aria-hidden="true">●</span> Unsaved
      </span>
      <p
        v-if="workspace.nameError.value"
        id="program-name-error"
        class="name-error-text"
        role="alert"
      >
        <span aria-hidden="true">⚠</span> {{ workspace.nameError.value }}
      </p>
    </div>

    <div class="toolbar-actions" role="group" aria-label="Program actions">
      <button
        type="button"
        :disabled="workspace.isBusy.value"
        @click="workspace.requestNewProgram()"
      >
        New
      </button>
      <button
        type="button"
        class="btn-primary"
        :disabled="workspace.isBusy.value"
        :aria-busy="isSaving ? 'true' : undefined"
        @click="handleSave"
      >
        {{ isSaving ? "Saving…" : "Save" }}
      </button>
      <button type="button" :disabled="workspace.isBusy.value" @click="handleSaveAsNew">
        Save As New
      </button>
      <button
        type="button"
        class="btn-run"
        :disabled="workspace.isRunning.value"
        :aria-busy="workspace.isRunning.value ? 'true' : undefined"
        title="Run current program draft (Ctrl/Cmd+Enter)"
        @click="handleRun"
      >
        <span aria-hidden="true">{{ workspace.isRunning.value ? "◌" : "▶" }}</span>
        {{ workspace.isRunning.value ? "Running…" : "Run" }}
      </button>
    </div>

    <div class="toolbar-view" role="group" aria-label="Canvas zoom controls">
      <button type="button" aria-label="Zoom out" @click="workspace.zoomOut()">−</button>
      <button
        type="button"
        :aria-label="`Reset view (${zoomPercent})`"
        @click="workspace.resetView()"
      >
        {{ zoomPercent }}
      </button>
      <button type="button" aria-label="Zoom in" @click="workspace.zoomIn()">+</button>
    </div>

    <div class="toolbar-utilities">
      <button
        type="button"
        aria-label="Keyboard shortcuts"
        title="Keyboard shortcuts (?)"
        @click="workspace.openShortcuts()"
      >
        ?
      </button>
      <button
        ref="codeToggleRef"
        type="button"
        :aria-expanded="workspace.isCodePanelOpen.value ? 'true' : 'false'"
        aria-controls="code-run-panel"
        title="Toggle Code & Run panel (Ctrl/Cmd+J)"
        @click="workspace.toggleCodePanel()"
      >
        Code &amp; Run
      </button>
      <button
        type="button"
        :aria-expanded="workspace.isDrawerOpen.value ? 'true' : 'false'"
        aria-controls="saved-programs-drawer"
        @click="workspace.toggleDrawer()"
      >
        Saved Programs
      </button>
    </div>
  </header>
</template>

<style scoped>
.editor-toolbar {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--space-3);
  padding: var(--space-2) var(--space-4);
  background: var(--color-surface);
  border-bottom: 2px solid var(--color-border);
}

.toolbar-title {
  margin: 0;
  font-size: 1.125rem;
  font-weight: 700;
  color: var(--color-text-primary);
}

.toolbar-name-group {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--space-2);
  flex: 1 1 220px;
}

.program-name-input {
  min-height: var(--target-min-size);
  min-width: 180px;
  flex: 1 1 200px;
  max-width: 320px;
  padding: 0 var(--space-3);
  border: 1px solid var(--color-border);
  border-radius: var(--radius-sm);
  background: var(--color-surface);
  color: var(--color-text-primary);
}

.program-name-input[aria-invalid="true"] {
  border: 2px solid var(--color-danger);
}

.unsaved-badge {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  padding: 2px 10px;
  border-radius: 999px;
  background: var(--color-warning-bg);
  color: var(--color-warning-text);
  border: 1px solid var(--color-warning-text);
  font-size: 0.85rem;
  font-weight: 600;
}

.name-error-text {
  margin: 0;
  font-size: 0.85rem;
  font-weight: 600;
  color: var(--color-danger);
}

.toolbar-actions,
.toolbar-view,
.toolbar-utilities {
  display: inline-flex;
  align-items: center;
  gap: var(--space-2);
}
</style>
