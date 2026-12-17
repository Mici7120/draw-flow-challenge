<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, ref, watch } from "vue";
import { formatNodeSummary, listCompatibleTargets } from "../domain/guardrails";
import { BLOCK_CATALOG, type GraphEdge, type GraphNode } from "../domain/programModel";
import type { EditorWorkspace } from "../state/useEditorWorkspace";
import { trapFocusKeydown } from "./focusTrap";

const props = defineProps<{ workspace: EditorWorkspace }>();
const panelRef = ref<HTMLElement | null>(null);
const outPortSelectRef = ref<HTMLSelectElement | null>(null);
const closeBtnRef = ref<HTMLButtonElement | null>(null);

const selectedSourcePort = ref("");
const selectedTargetIndex = ref<number>(-1);
let previousFocus: HTMLElement | null = null;
let keydownBound = false;

const activeNode = computed<GraphNode | null>(() => {
  const session = props.workspace.wiringSession.value;
  if (!session) {
    return null;
  }
  return props.workspace.graph.value.nodes.find((n) => n.id === session.nodeId) ?? null;
});

const outputPorts = computed(() => {
  if (!activeNode.value) {
    return [];
  }
  return BLOCK_CATALOG[activeNode.value.kind].outputs;
});

const compatibleTargets = computed(() => {
  if (!activeNode.value || !selectedSourcePort.value) {
    return [];
  }
  return listCompatibleTargets(
    props.workspace.graph.value,
    activeNode.value.id,
    selectedSourcePort.value,
  );
});

const attachedEdges = computed(() => {
  if (!activeNode.value) {
    return [];
  }
  const nodeId = activeNode.value.id;
  return props.workspace.graph.value.edges
    .filter((e) => e.source === nodeId || e.target === nodeId)
    .map((edge) => ({
      edge,
      direction: edge.source === nodeId ? "Outgoing" : "Incoming",
      summary: describeEdge(edge),
    }));
});

function describeEdge(edge: GraphEdge): string {
  const nodes = props.workspace.graph.value.nodes;
  const src = nodes.find((n) => n.id === edge.source);
  const tgt = nodes.find((n) => n.id === edge.target);
  const srcName = src ? formatNodeSummary(src) : edge.source;
  const tgtName = tgt ? formatNodeSummary(tgt) : edge.target;
  return `${srcName} (${edge.source_port}) → ${tgtName} (${edge.target_port})`;
}

function syncDefaults(): void {
  const firstOut = outputPorts.value[0];
  selectedSourcePort.value = firstOut ? firstOut.name : "";
  selectedTargetIndex.value = compatibleTargets.value.length > 0 ? 0 : -1;
}

function onDocumentKeydown(event: KeyboardEvent): void {
  if (!activeNode.value) {
    return;
  }
  if (event.key === "Escape") {
    event.preventDefault();
    event.stopPropagation();
    props.workspace.closeWiringSession();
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
  () => props.workspace.wiringSession.value,
  async (session, prevSession) => {
    if (session) {
      if (!prevSession) {
        previousFocus = document.activeElement as HTMLElement | null;
      }
      bindDocumentKeydown();
      syncDefaults();
      await nextTick();
      if (!props.workspace.wiringSession.value) {
        return;
      }
      if (outPortSelectRef.value) {
        outPortSelectRef.value.focus();
      } else {
        closeBtnRef.value?.focus();
      }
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

watch(selectedSourcePort, () => {
  selectedTargetIndex.value = compatibleTargets.value.length > 0 ? 0 : -1;
});

watch(compatibleTargets, (targets) => {
  if (targets.length === 0) {
    selectedTargetIndex.value = -1;
  } else if (selectedTargetIndex.value < 0 || selectedTargetIndex.value >= targets.length) {
    selectedTargetIndex.value = 0;
  }
});

async function handleConnect(): Promise<void> {
  if (!activeNode.value || !selectedSourcePort.value) {
    return;
  }
  const target = compatibleTargets.value[selectedTargetIndex.value];
  if (!target) {
    return;
  }
  props.workspace.connectPorts(
    activeNode.value.id,
    selectedSourcePort.value,
    target.targetId,
    target.targetPort,
  );
  await nextTick();
  if (compatibleTargets.value.length === 0) {
    (outPortSelectRef.value ?? closeBtnRef.value)?.focus();
  }
}

async function handleDisconnect(edgeId: string): Promise<void> {
  props.workspace.disconnectEdge(edgeId);
  await nextTick();
  const remainingDisconnect =
    panelRef.value?.querySelector<HTMLButtonElement>("[data-disconnect-btn]");
  if (remainingDisconnect) {
    remainingDisconnect.focus();
  } else {
    (outPortSelectRef.value ?? closeBtnRef.value)?.focus();
  }
}
</script>

<template>
  <div v-if="activeNode" class="dialog-backdrop">
    <div
      ref="panelRef"
      class="dialog-panel"
      role="dialog"
      aria-modal="true"
      aria-labelledby="wiring-dialog-title"
      tabindex="-1"
    >
      <h2 id="wiring-dialog-title" class="dialog-title">
        Connect &amp; Disconnect Ports — {{ formatNodeSummary(activeNode) }}
      </h2>

      <section class="wiring-section" aria-labelledby="wiring-connect-heading">
        <h3 id="wiring-connect-heading" class="section-title">Create a connection</h3>
        <p v-if="outputPorts.length === 0" class="muted-note">This block has no outgoing ports.</p>
        <div v-else class="wiring-form">
          <div class="field-row">
            <label for="wiring-source-port">Outgoing port</label>
            <select
              id="wiring-source-port"
              ref="outPortSelectRef"
              v-model="selectedSourcePort"
              class="field-select"
            >
              <option v-for="port in outputPorts" :key="port.name" :value="port.name">
                {{ port.label }} ({{ port.family }})
              </option>
            </select>
          </div>

          <div class="field-row">
            <label for="wiring-target-port">Compatible target port</label>
            <select
              id="wiring-target-port"
              v-model.number="selectedTargetIndex"
              class="field-select"
              :disabled="compatibleTargets.length === 0"
            >
              <option v-if="compatibleTargets.length === 0" :value="-1">
                No compatible targets available
              </option>
              <option
                v-for="(target, index) in compatibleTargets"
                :key="`${index}-${target.targetId}-${target.targetPort}`"
                :value="index"
              >
                {{ target.label }}
              </option>
            </select>
          </div>

          <button
            type="button"
            class="btn-primary"
            :disabled="compatibleTargets.length === 0"
            @click="handleConnect"
          >
            Connect
          </button>
        </div>
      </section>

      <section class="wiring-section" aria-labelledby="wiring-disconnect-heading">
        <h3 id="wiring-disconnect-heading" class="section-title">Attached wires</h3>
        <p v-if="attachedEdges.length === 0" class="muted-note">
          No wires are currently attached to this block.
        </p>
        <ul v-else class="edge-list">
          <li v-for="entry in attachedEdges" :key="entry.edge.id" class="edge-item">
            <span class="edge-summary">
              <strong>{{ entry.direction }}:</strong> {{ entry.summary }}
            </span>
            <button
              type="button"
              data-disconnect-btn
              :aria-label="`Disconnect ${entry.summary}`"
              @click="handleDisconnect(entry.edge.id)"
            >
              Disconnect
            </button>
          </li>
        </ul>
      </section>

      <div class="dialog-actions">
        <button ref="closeBtnRef" type="button" @click="workspace.closeWiringSession()">
          Done
        </button>
      </div>
    </div>
  </div>
</template>

<style scoped>
.dialog-title {
  margin: 0 0 var(--space-3) 0;
  font-size: 1.05rem;
}

.wiring-section {
  margin-bottom: var(--space-4);
}

.section-title {
  margin: 0 0 var(--space-2) 0;
  font-size: 0.92rem;
  color: var(--color-text-secondary);
}

.wiring-form {
  display: flex;
  flex-direction: column;
  gap: var(--space-2);
}

.field-row {
  display: flex;
  flex-direction: column;
  gap: 4px;
}

.field-select {
  min-height: var(--target-min-size);
  padding: 0 var(--space-2);
  border: 1px solid var(--color-border);
  border-radius: var(--radius-sm);
  background: var(--color-surface);
}

.muted-note {
  margin: 0;
  font-size: 0.9rem;
  color: var(--color-text-secondary);
}

.edge-list {
  list-style: none;
  margin: 0;
  padding: 0;
  display: flex;
  flex-direction: column;
  gap: var(--space-2);
}

.edge-item {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-2);
  padding: var(--space-2);
  border: 1px solid var(--color-border-muted);
  border-radius: var(--radius-sm);
  background: var(--color-surface-subtle);
}

.edge-summary {
  font-size: 0.85rem;
}
</style>
