<script setup lang="ts">
import {
  BLOCK_CATALOG,
  BLOCK_DND_MIME,
  BLOCK_KINDS,
  MAX_NODES,
  type BlockSpec,
  type NodeKind,
} from "../domain/programModel";
import type { EditorWorkspace } from "../state/useEditorWorkspace";

const props = defineProps<{ workspace: EditorWorkspace }>();

const flowSpecs: BlockSpec[] = BLOCK_KINDS.map((k) => BLOCK_CATALOG[k]).filter(
  (s) => s.category === "flow",
);
const statementAndValueSpecs: BlockSpec[] = BLOCK_KINDS.map((k) => BLOCK_CATALOG[k]).filter(
  (s) => s.category !== "flow",
);

function isGuarded(kind: NodeKind): boolean {
  if (!props.workspace.canAddMore.value) {
    return true;
  }
  return kind === "start" && props.workspace.hasStartBlock.value;
}

function onDragStart(event: DragEvent, kind: NodeKind): void {
  if (!event.dataTransfer) {
    return;
  }
  event.dataTransfer.setData(BLOCK_DND_MIME, kind);
  event.dataTransfer.setData("text/plain", kind);
  event.dataTransfer.effectAllowed = "copy";
}
</script>

<template>
  <aside class="block-palette" aria-label="Block palette">
    <div class="palette-header">
      <h2 class="palette-title">Blocks</h2>
      <span class="block-counter" aria-label="Block count">
        {{ workspace.blockCount.value }} / {{ MAX_NODES }}
      </span>
    </div>

    <section class="palette-group" aria-labelledby="palette-group-flow">
      <h3 id="palette-group-flow" class="palette-group-title">Flow</h3>
      <ul class="palette-list">
        <li v-for="spec in flowSpecs" :key="spec.kind">
          <button
            type="button"
            class="palette-item"
            draggable="true"
            :aria-label="`Add ${spec.label} block`"
            :aria-disabled="isGuarded(spec.kind) ? 'true' : undefined"
            @click="workspace.addBlock(spec.kind)"
            @dragstart="onDragStart($event, spec.kind)"
          >
            <span class="port-marker port-marker--flow" aria-hidden="true">◆</span>
            <span>{{ spec.label }}</span>
          </button>
        </li>
      </ul>
    </section>

    <section class="palette-group" aria-labelledby="palette-group-stmt-val">
      <h3 id="palette-group-stmt-val" class="palette-group-title">Statements &amp; Values</h3>
      <ul class="palette-list">
        <li v-for="spec in statementAndValueSpecs" :key="spec.kind">
          <button
            type="button"
            class="palette-item"
            draggable="true"
            :aria-label="`Add ${spec.label} block`"
            :aria-disabled="isGuarded(spec.kind) ? 'true' : undefined"
            @click="workspace.addBlock(spec.kind)"
            @dragstart="onDragStart($event, spec.kind)"
          >
            <span
              :class="[
                'port-marker',
                spec.category === 'value' ? 'port-marker--value' : 'port-marker--flow',
              ]"
              aria-hidden="true"
            >
              {{ spec.category === "value" ? "●" : "◆" }}
            </span>
            <span>{{ spec.label }}</span>
          </button>
        </li>
      </ul>
    </section>
  </aside>
</template>

<style scoped>
.block-palette {
  width: 220px;
  flex-shrink: 0;
  background: var(--color-surface);
  border-right: 2px solid var(--color-border);
  padding: var(--space-3);
  overflow-y: auto;
  display: flex;
  flex-direction: column;
  gap: var(--space-4);
}

.palette-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-2);
}

.palette-title {
  margin: 0;
  font-size: 1rem;
  font-weight: 700;
}

.block-counter {
  font-size: 0.85rem;
  font-weight: 600;
  color: var(--color-text-secondary);
  background: var(--color-surface-subtle);
  padding: 2px 8px;
  border-radius: 999px;
  border: 1px solid var(--color-border-muted);
}

.palette-group-title {
  margin: 0 0 var(--space-2) 0;
  font-size: 0.85rem;
  font-weight: 700;
  color: var(--color-text-secondary);
  text-transform: uppercase;
  letter-spacing: 0.04em;
}

.palette-list {
  list-style: none;
  margin: 0;
  padding: 0;
  display: flex;
  flex-direction: column;
  gap: var(--space-2);
}

.palette-item {
  width: 100%;
  justify-content: flex-start;
  font-weight: 500;
}

.port-marker {
  font-size: 0.8rem;
  line-height: 1;
}

.port-marker--flow {
  color: var(--color-flow-port);
}

.port-marker--value {
  color: var(--color-value-port);
}
</style>
