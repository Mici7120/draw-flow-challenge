<script setup lang="ts">
import { nextTick, onBeforeUnmount, onMounted, ref, shallowRef, watch } from "vue";
import { createDrawflowAdapter, type DrawflowAdapter } from "../canvas/drawflowAdapter";
import { BLOCK_DND_MIME, isNodeKind } from "../domain/programModel";
import type { EditorWorkspace } from "../state/useEditorWorkspace";
import BlockNodeCard from "./BlockNodeCard.vue";

const props = defineProps<{ workspace: EditorWorkspace }>();

const regionRef = ref<HTMLElement | null>(null);
const canvasHostRef = ref<HTMLElement | null>(null);
const slotElements = shallowRef<Map<string, HTMLElement>>(new Map());
let adapter: DrawflowAdapter | null = null;

function syncCanvas(): void {
  if (!adapter) {
    return;
  }
  slotElements.value = adapter.syncFromGraph(
    props.workspace.graph.value,
    props.workspace.selectedNodeId.value,
  );
}

function isModalOpenOrEditableFocused(): boolean {
  if (
    props.workspace.wiringSession.value !== null ||
    props.workspace.pendingDiscard.value !== null ||
    props.workspace.isShortcutsOpen.value
  ) {
    return true;
  }
  const active = document.activeElement;
  if (!active) {
    return false;
  }
  if (active.closest('[role="dialog"]')) {
    return true;
  }
  const tag = active.tagName;
  return tag === "INPUT" || tag === "SELECT" || tag === "TEXTAREA";
}

function focusSelectedCardIfSafe(): void {
  if (!regionRef.value || isModalOpenOrEditableFocused()) {
    return;
  }
  const id = props.workspace.selectedNodeId.value;
  if (!id) {
    regionRef.value.focus();
    return;
  }
  const cards = regionRef.value.querySelectorAll<HTMLElement>(".block-card[data-node-id]");
  for (const card of cards) {
    if (card.dataset.nodeId === id) {
      card.focus();
      break;
    }
  }
}

onMounted(() => {
  if (!canvasHostRef.value) {
    return;
  }
  adapter = createDrawflowAdapter(canvasHostRef.value, {
    onNodeMoved: (nodeId, pos) => props.workspace.moveNode(nodeId, pos),
    onNodeRemoved: (nodeId) => props.workspace.deleteNode(nodeId),
    onConnectionRequested: (sourceId, sourcePort, targetId, targetPort) =>
      props.workspace.connectPorts(sourceId, sourcePort, targetId, targetPort),
    onConnectionRemoved: (sourceId, sourcePort, targetId, targetPort) =>
      props.workspace.disconnectPorts(sourceId, sourcePort, targetId, targetPort),
    onNodeSelected: (nodeId) => props.workspace.selectNode(nodeId),
    onPanChanged: (pan) => props.workspace.setPan(pan),
    onZoomChanged: (zoom, pan) => {
      props.workspace.setZoom(zoom);
      props.workspace.setPan(pan);
    },
  });
  syncCanvas();
  adapter.setZoom(props.workspace.zoom.value);
  adapter.setPan(props.workspace.pan.value);
  void nextTick().then(() => {
    adapter?.refreshConnections();
  });
});

onBeforeUnmount(() => {
  adapter?.destroy();
  adapter = null;
  slotElements.value = new Map();
});

watch(
  () => props.workspace.graph.value,
  async (nextGraph, prevGraph) => {
    const hadCanvasFocus = Boolean(
      document.activeElement && regionRef.value?.contains(document.activeElement),
    );
    const addedBlock = prevGraph !== undefined && nextGraph.nodes.length > prevGraph.nodes.length;
    const removedBlock = prevGraph !== undefined && nextGraph.nodes.length < prevGraph.nodes.length;
    const removedLastBlock =
      prevGraph !== undefined && prevGraph.nodes.length > 0 && nextGraph.nodes.length === 0;
    syncCanvas();
    await nextTick();
    adapter?.refreshConnections();
    if (addedBlock || removedLastBlock || (removedBlock && hadCanvasFocus)) {
      await nextTick();
      focusSelectedCardIfSafe();
    }
  },
);

watch(
  () => props.workspace.selectedNodeId.value,
  async () => {
    syncCanvas();
    await nextTick();
    const active = document.activeElement;
    if (active === document.body || (active && regionRef.value?.contains(active))) {
      focusSelectedCardIfSafe();
    }
  },
);

watch(
  () => props.workspace.zoom.value,
  (z) => {
    adapter?.setZoom(z);
  },
);

watch(
  () => props.workspace.pan.value,
  (p) => {
    adapter?.setPan(p);
  },
);

function onDrop(event: DragEvent): void {
  const dt = event.dataTransfer;
  if (!dt || !regionRef.value) {
    return;
  }
  const rawKind = (dt.getData(BLOCK_DND_MIME) || dt.getData("text/plain")).trim();
  if (!isNodeKind(rawKind)) {
    return;
  }
  const rect = regionRef.value.getBoundingClientRect();
  const zoom = props.workspace.zoom.value || 1;
  const pan = props.workspace.pan.value;
  const x = (event.clientX - rect.left - pan.x) / zoom;
  const y = (event.clientY - rect.top - pan.y) / zoom;
  props.workspace.addBlock(rawKind, { x, y });
}

defineExpose({ focusSelectedCard: focusSelectedCardIfSafe });
</script>

<template>
  <section
    ref="regionRef"
    class="canvas-region"
    role="region"
    aria-label="Program canvas"
    tabindex="-1"
    @dragover.prevent
    @drop.prevent="onDrop"
  >
    <div ref="canvasHostRef" class="drawflow-host"></div>

    <template v-for="node in workspace.graph.value.nodes" :key="node.id">
      <Teleport v-if="slotElements.get(node.id)" :to="slotElements.get(node.id)">
        <BlockNodeCard :node="node" :workspace="workspace" />
      </Teleport>
    </template>
  </section>
</template>

<style scoped>
.canvas-region {
  position: relative;
  flex: 1 1 auto;
  min-width: 0;
  min-height: 0;
  overflow: hidden;
  background-color: var(--color-canvas-bg);
  background-image: radial-gradient(var(--color-canvas-grid) 1px, transparent 1px);
  background-size: 20px 20px;
}

.drawflow-host {
  width: 100%;
  height: 100%;
}

.drawflow-host :deep(.drawflow) {
  transform-origin: 0 0;
}

.drawflow-host :deep(.drawflow-node) {
  background: transparent;
  border: none;
  padding: 0;
  width: auto;
  min-height: auto;
  box-shadow: none;
}

.drawflow-host :deep(.drawflow-node.selected) {
  background: transparent;
  box-shadow: none;
}

.drawflow-host :deep(.drawflow-node .input),
.drawflow-host :deep(.drawflow-node .output) {
  width: 24px;
  height: 24px;
  border: 2px solid var(--color-surface);
}

.drawflow-host :deep(.drawflow-node .input) {
  left: -12px;
}

.drawflow-host :deep(.drawflow-node .output) {
  right: -12px;
}

.drawflow-host :deep(.drawflow-node [data-port-family="flow"]) {
  background: var(--color-flow-port);
  border-radius: 4px;
}

.drawflow-host :deep(.drawflow-node [data-port-family="value"]) {
  background: var(--color-value-port);
  border-radius: 999px;
}

.drawflow-host :deep(.connection .main-path) {
  stroke: var(--color-border);
  stroke-width: 3px;
}
</style>
