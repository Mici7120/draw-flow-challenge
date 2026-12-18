<script setup lang="ts">
import { nextTick, onBeforeUnmount, onMounted, ref } from "vue";
import { createHttpProgramClient, type ProgramApiClient } from "./api/programClient";
import BlockPalette from "./components/BlockPalette.vue";
import CodeRunPanel from "./components/CodeRunPanel.vue";
import DiscardConfirmDialog from "./components/DiscardConfirmDialog.vue";
import DrawflowCanvas from "./components/DrawflowCanvas.vue";
import EditorToolbar from "./components/EditorToolbar.vue";
import KeyboardWiringDialog from "./components/KeyboardWiringDialog.vue";
import SavedProgramsDrawer from "./components/SavedProgramsDrawer.vue";
import ShortcutsHelpDialog from "./components/ShortcutsHelpDialog.vue";
import StatusAnnouncementBar from "./components/StatusAnnouncementBar.vue";
import { useEditorWorkspace } from "./state/useEditorWorkspace";

const props = defineProps<{
  client?: ProgramApiClient;
}>();

const workspace = useEditorWorkspace(props.client ?? createHttpProgramClient());
const toolbarRef = ref<InstanceType<typeof EditorToolbar> | null>(null);
const canvasRef = ref<InstanceType<typeof DrawflowCanvas> | null>(null);
let mediaQuery: MediaQueryList | null = null;

function isEditableTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) {
    return false;
  }
  const tag = target.tagName;
  if (tag === "INPUT" || tag === "SELECT" || tag === "TEXTAREA") {
    return true;
  }
  return target.isContentEditable || Boolean(target.closest('[contenteditable="true"]'));
}

function isAnyModalOpen(): boolean {
  return (
    workspace.pendingDiscard.value !== null ||
    workspace.isShortcutsOpen.value ||
    workspace.wiringSession.value !== null
  );
}

async function focusBlockOnCanvas(blockId: string): Promise<void> {
  workspace.selectNode(blockId);
  await nextTick();
  canvasRef.value?.focusSelectedCard();
}

async function handleCloseCodePanel(): Promise<void> {
  const panel = document.getElementById("code-run-panel");
  const hadFocusInside = Boolean(
    panel && document.activeElement && panel.contains(document.activeElement),
  );
  workspace.closeCodePanel();
  if (hadFocusInside) {
    await nextTick();
    toolbarRef.value?.focusCodeToggle();
  }
}

function onMediaChange(event: MediaQueryListEvent): void {
  workspace.setCompactViewport(event.matches);
}

async function onGlobalKeydown(event: KeyboardEvent): Promise<void> {
  const mod = event.ctrlKey || event.metaKey;

  if (
    event.key === "?" &&
    workspace.isShortcutsOpen.value &&
    workspace.pendingDiscard.value === null &&
    workspace.wiringSession.value === null &&
    !isEditableTarget(event.target) &&
    !mod &&
    !event.altKey
  ) {
    event.preventDefault();
    workspace.closeShortcuts();
    return;
  }

  if (isAnyModalOpen()) {
    return;
  }

  // Ctrl/Cmd+Enter runs current draft (allowed inside editable inputs, blocked inside modals).
  if (mod && !event.altKey && !event.shiftKey && event.key === "Enter") {
    event.preventDefault();
    const res = await workspace.runProgram();
    if (res === null && workspace.highlightedBlockIds.value[0]) {
      await focusBlockOnCanvas(workspace.highlightedBlockIds.value[0]);
    }
    return;
  }

  if (mod && !event.altKey && !event.shiftKey && event.key.toLowerCase() === "s") {
    event.preventDefault();
    const ok = await workspace.saveProgram();
    if (!ok && workspace.nameError.value) {
      await nextTick();
      toolbarRef.value?.focusNameInput();
    }
    return;
  }

  if (mod && !event.altKey && !event.shiftKey && event.key.toLowerCase() === "o") {
    event.preventDefault();
    await workspace.toggleDrawer();
    return;
  }

  // Ctrl/Cmd+J toggles Code & Run (blocked inside editable inputs and open modals).
  if (
    mod &&
    !event.altKey &&
    !event.shiftKey &&
    !isEditableTarget(event.target) &&
    event.key.toLowerCase() === "j"
  ) {
    event.preventDefault();
    if (workspace.isCodePanelOpen.value) {
      await handleCloseCodePanel();
    } else {
      workspace.openCodePanel();
    }
    return;
  }

  if (isEditableTarget(event.target) || mod || event.altKey) {
    return;
  }

  if (event.key === "?") {
    event.preventDefault();
    workspace.openShortcuts();
    return;
  }

  if (event.key === "]") {
    event.preventDefault();
    workspace.cycleFocusNode(1);
    await nextTick();
    canvasRef.value?.focusSelectedCard();
    return;
  }

  if (event.key === "[") {
    event.preventDefault();
    workspace.cycleFocusNode(-1);
    await nextTick();
    canvasRef.value?.focusSelectedCard();
  }
}

function onBeforeUnload(event: BeforeUnloadEvent): void {
  if (workspace.shouldWarnBeforeUnload()) {
    event.preventDefault();
    event.returnValue = "";
  }
}

onMounted(() => {
  if (typeof window.matchMedia === "function") {
    mediaQuery = window.matchMedia("(max-width: 1279px)");
    workspace.setCompactViewport(mediaQuery.matches);
    mediaQuery.addEventListener("change", onMediaChange);
  }
  window.addEventListener("keydown", onGlobalKeydown);
  window.addEventListener("beforeunload", onBeforeUnload);
});

onBeforeUnmount(() => {
  mediaQuery?.removeEventListener("change", onMediaChange);
  mediaQuery = null;
  window.removeEventListener("keydown", onGlobalKeydown);
  window.removeEventListener("beforeunload", onBeforeUnload);
});
</script>

<template>
  <div class="app-shell">
    <a href="#main-canvas" class="skip-link">Skip to canvas</a>

    <EditorToolbar ref="toolbarRef" :workspace="workspace" @focus-block="focusBlockOnCanvas" />

    <div class="workspace-body">
      <BlockPalette :workspace="workspace" />

      <main id="main-canvas" tabindex="-1" class="workspace-main">
        <DrawflowCanvas ref="canvasRef" :workspace="workspace" />
        <StatusAnnouncementBar :workspace="workspace" />
      </main>

      <CodeRunPanel
        :workspace="workspace"
        @focus-block="focusBlockOnCanvas"
        @close-panel="handleCloseCodePanel"
      />
      <SavedProgramsDrawer :workspace="workspace" />
    </div>

    <DiscardConfirmDialog :workspace="workspace" />
    <ShortcutsHelpDialog :workspace="workspace" />
    <KeyboardWiringDialog :workspace="workspace" />
  </div>
</template>

<style scoped>
.app-shell {
  display: flex;
  flex-direction: column;
  height: 100vh;
  width: 100vw;
  overflow: hidden;
  background: var(--color-canvas-bg);
}

.workspace-body {
  display: flex;
  flex: 1 1 auto;
  min-height: 0;
  min-width: 0;
  overflow: hidden;
}

.workspace-main {
  display: flex;
  flex-direction: column;
  flex: 1 1 auto;
  min-width: 0;
  min-height: 0;
  overflow: hidden;
}
</style>
