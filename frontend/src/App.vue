<script setup lang="ts">
import { nextTick, onBeforeUnmount, onMounted, ref } from "vue";
import { createHttpProgramClient, type ProgramApiClient } from "./api/programClient";
import BlockPalette from "./components/BlockPalette.vue";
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
  window.addEventListener("keydown", onGlobalKeydown);
  window.addEventListener("beforeunload", onBeforeUnload);
});

onBeforeUnmount(() => {
  window.removeEventListener("keydown", onGlobalKeydown);
  window.removeEventListener("beforeunload", onBeforeUnload);
});
</script>

<template>
  <div class="app-shell">
    <a href="#main-canvas" class="skip-link">Skip to canvas</a>

    <EditorToolbar ref="toolbarRef" :workspace="workspace" />

    <div class="workspace-body">
      <BlockPalette :workspace="workspace" />

      <main id="main-canvas" tabindex="-1" class="workspace-main">
        <DrawflowCanvas ref="canvasRef" :workspace="workspace" />
        <StatusAnnouncementBar :workspace="workspace" />
      </main>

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
