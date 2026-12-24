<script setup lang="ts">
import { computed, reactive, watch } from "vue";
import { isValuePortWired } from "../domain/guardrails";
import {
  BLOCK_CATALOG,
  COMPARE_OPERATORS,
  HTTP_METHODS,
  MATH_OPERATORS,
  type GraphNode,
  parseOptionalNumber,
} from "../domain/programModel";
import type { EditorWorkspace } from "../state/useEditorWorkspace";

type NumericField = "value" | "left" | "right" | "from" | "to";
const NUMERIC_FIELDS: readonly NumericField[] = ["value", "left", "right", "from", "to"];

const props = defineProps<{
  node: GraphNode;
  workspace: EditorWorkspace;
}>();

const spec = computed(() => BLOCK_CATALOG[props.node.kind]);
const isSelected = computed(() => props.workspace.selectedNodeId.value === props.node.id);
const isHighlighted = computed(() =>
  props.workspace.highlightedBlockIds.value.includes(props.node.id),
);
const accessibleLabel = computed(() =>
  isHighlighted.value
    ? `${spec.value.label} block (${props.node.id}), has validation issue`
    : `${spec.value.label} block (${props.node.id})`,
);

function formatNumberValue(val: number | undefined): string {
  return val === undefined ? "" : String(val);
}

// Local string drafts preserve intermediate numeric typing states ("-", "-.", ".5", "2.")
// while workspace.graph strictly stores `number | undefined`.
const numberDrafts = reactive<Record<NumericField, string>>({
  value: formatNumberValue(props.node.data.value),
  left: formatNumberValue(props.node.data.left),
  right: formatNumberValue(props.node.data.right),
  from: formatNumberValue(props.node.data.from),
  to: formatNumberValue(props.node.data.to),
});

watch(
  () => props.node.data,
  (data) => {
    for (const field of NUMERIC_FIELDS) {
      const externalVal = data[field];
      const parsedDraft = parseOptionalNumber(numberDrafts[field]);
      if (externalVal !== parsedDraft) {
        numberDrafts[field] = formatNumberValue(externalVal);
      }
    }
  },
  { deep: true },
);

function isWired(portName: string): boolean {
  return isValuePortWired(props.workspace.graph.value, props.node.id, portName);
}

function onTextField(
  field: "name" | "operator" | "text" | "method" | "url" | "body",
  event: Event,
): void {
  const target = event.target as HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement;
  const val = target.value;
  if (field === "name") {
    props.workspace.updateNodeData(props.node.id, { name: val === "" ? undefined : val });
  } else if (field === "operator") {
    props.workspace.updateNodeData(props.node.id, { operator: val });
  } else if (field === "method") {
    props.workspace.updateNodeData(props.node.id, { method: val });
  } else {
    props.workspace.updateNodeData(props.node.id, { [field]: val });
  }
}

function onNumberField(field: NumericField, event: Event): void {
  const target = event.target as HTMLInputElement;
  numberDrafts[field] = target.value;
  const parsed = parseOptionalNumber(target.value);
  props.workspace.updateNodeData(props.node.id, { [field]: parsed });
}

function onNumberBlur(field: NumericField): void {
  numberDrafts[field] = formatNumberValue(props.node.data[field]);
}

function onCardFocus(): void {
  props.workspace.selectNode(props.node.id);
}

function onCardKeydown(event: KeyboardEvent): void {
  // Only handle block-level shortcuts when the block container itself is focused,
  // never when typing inside an inline input/select or pressing a child button.
  if (event.target !== event.currentTarget) {
    return;
  }

  const hasDisallowedMod = event.ctrlKey || event.metaKey || event.altKey;
  if (hasDisallowedMod && event.key !== "Delete" && event.key !== "Backspace") {
    return;
  }

  const step = event.shiftKey ? 48 : 16;
  switch (event.key) {
    case "ArrowUp":
      event.preventDefault();
      event.stopPropagation();
      props.workspace.nudgeSelectedNode(0, -step);
      break;
    case "ArrowDown":
      event.preventDefault();
      event.stopPropagation();
      props.workspace.nudgeSelectedNode(0, step);
      break;
    case "ArrowLeft":
      event.preventDefault();
      event.stopPropagation();
      props.workspace.nudgeSelectedNode(-step, 0);
      break;
    case "ArrowRight":
      event.preventDefault();
      event.stopPropagation();
      props.workspace.nudgeSelectedNode(step, 0);
      break;
    case "c":
    case "C":
      event.preventDefault();
      event.stopPropagation();
      props.workspace.openWiringSession(props.node.id);
      break;
    case "Delete":
    case "Backspace":
      event.preventDefault();
      event.stopPropagation();
      props.workspace.deleteNode(props.node.id);
      break;
    default:
      break;
  }
}
</script>

<template>
  <div
    class="block-card"
    :class="{
      'block-card--selected': isSelected,
      'block-card--highlighted': isHighlighted,
    }"
    role="group"
    tabindex="0"
    :aria-label="accessibleLabel"
    :data-node-id="node.id"
    :data-node-kind="node.kind"
    @focus="onCardFocus"
    @click="onCardFocus"
    @keydown="onCardKeydown"
  >
    <div class="block-header">
      <span class="block-heading">
        <span
          :class="[
            'block-badge',
            spec.category === 'value' ? 'block-badge--value' : 'block-badge--flow',
          ]"
          aria-hidden="true"
        >
          {{ spec.category === "value" ? "●" : "◆" }}
        </span>
        <strong>{{ spec.label }}</strong>
        <span v-if="isHighlighted" class="issue-badge">
          <span aria-hidden="true">⚠</span> Issue
        </span>
      </span>
      <div class="block-actions" @mousedown.stop @pointerdown.stop>
        <button
          type="button"
          class="block-action-btn"
          :aria-label="`Connect ports for ${spec.label} (${node.id})`"
          title="Connect or disconnect ports (C)"
          @click.stop="workspace.openWiringSession(node.id)"
        >
          Wire
        </button>
        <button
          type="button"
          class="block-action-btn block-action-btn--delete"
          :aria-label="`Delete ${spec.label} (${node.id})`"
          title="Delete block (Delete)"
          @click.stop="workspace.deleteNode(node.id)"
        >
          ×
        </button>
      </div>
    </div>

    <div class="block-fields" @mousedown.stop @pointerdown.stop>
      <p v-if="node.kind === 'start'" class="block-hint">Entry point (connect Next to begin)</p>
      <p v-else-if="node.kind === 'code_block'" class="block-hint">
        Groups nested statements (Body → Next)
      </p>

      <template v-else-if="node.kind === 'number'">
        <label class="field-label" :for="`${node.id}-value`">Numeric value</label>
        <input
          :id="`${node.id}-value`"
          type="text"
          inputmode="decimal"
          class="field-input"
          placeholder="0"
          :value="numberDrafts.value"
          @input="onNumberField('value', $event)"
          @blur="onNumberBlur('value')"
        />
      </template>

      <template v-else-if="node.kind === 'string'">
        <label class="field-label" :for="`${node.id}-text`">Text value</label>
        <input
          :id="`${node.id}-text`"
          type="text"
          class="field-input"
          placeholder="Hello"
          :value="node.data.text ?? ''"
          @input="onTextField('text', $event)"
        />
      </template>

      <template v-else-if="node.kind === 'concat'">
        <div class="field-header-row">
          <label class="field-label" :for="`${node.id}-left`">Left literal</label>
          <span v-if="isWired('left')" class="wired-pill">Wired</span>
        </div>
        <input
          :id="`${node.id}-left`"
          type="text"
          inputmode="decimal"
          class="field-input"
          placeholder="Wire a value or type a number"
          :disabled="isWired('left')"
          :value="numberDrafts.left"
          @input="onNumberField('left', $event)"
          @blur="onNumberBlur('left')"
        />

        <div class="field-header-row">
          <label class="field-label" :for="`${node.id}-right`">Right literal</label>
          <span v-if="isWired('right')" class="wired-pill">Wired</span>
        </div>
        <input
          :id="`${node.id}-right`"
          type="text"
          inputmode="decimal"
          class="field-input"
          placeholder="Wire a value or type a number"
          :disabled="isWired('right')"
          :value="numberDrafts.right"
          @input="onNumberField('right', $event)"
          @blur="onNumberBlur('right')"
        />
      </template>

      <template v-else-if="node.kind === 'http_request'">
        <label class="field-label" :for="`${node.id}-method`">HTTP method</label>
        <select
          :id="`${node.id}-method`"
          class="field-input"
          :value="(node.data.method ?? 'GET').toUpperCase()"
          @change="onTextField('method', $event)"
        >
          <option v-for="m in HTTP_METHODS" :key="m" :value="m">{{ m }}</option>
        </select>

        <div class="field-header-row">
          <label class="field-label" :for="`${node.id}-url`">URL (https://)</label>
          <span v-if="isWired('url')" class="wired-pill">Wired</span>
        </div>
        <input
          :id="`${node.id}-url`"
          type="url"
          class="field-input"
          placeholder="https://example.com"
          :disabled="isWired('url')"
          :value="node.data.url ?? ''"
          @input="onTextField('url', $event)"
        />

        <template v-if="(node.data.method ?? 'GET').toUpperCase() === 'POST'">
          <div class="field-header-row">
            <label class="field-label" :for="`${node.id}-body`">Request body</label>
            <span v-if="isWired('body')" class="wired-pill">Wired</span>
          </div>
          <input
            :id="`${node.id}-body`"
            type="text"
            class="field-input"
            placeholder="Optional body text"
            :disabled="isWired('body')"
            :value="node.data.body ?? ''"
            @input="onTextField('body', $event)"
          />
        </template>
      </template>

      <template v-else-if="node.kind === 'variable'">
        <label class="field-label" :for="`${node.id}-name`">Variable name</label>
        <input
          :id="`${node.id}-name`"
          type="text"
          class="field-input"
          placeholder="x"
          :value="node.data.name ?? ''"
          @input="onTextField('name', $event)"
        />
      </template>

      <template v-else-if="node.kind === 'assign'">
        <label class="field-label" :for="`${node.id}-name`">Variable name</label>
        <input
          :id="`${node.id}-name`"
          type="text"
          class="field-input"
          placeholder="x"
          :value="node.data.name ?? ''"
          @input="onTextField('name', $event)"
        />
        <div class="field-header-row">
          <label class="field-label" :for="`${node.id}-value`">Value literal</label>
          <span v-if="isWired('value')" class="wired-pill">Wired</span>
        </div>
        <input
          :id="`${node.id}-value`"
          type="text"
          inputmode="decimal"
          class="field-input"
          placeholder="0"
          :disabled="isWired('value')"
          :value="numberDrafts.value"
          @input="onNumberField('value', $event)"
          @blur="onNumberBlur('value')"
        />
      </template>

      <template v-else-if="node.kind === 'math'">
        <label class="field-label" :for="`${node.id}-op`">Math operator</label>
        <select
          :id="`${node.id}-op`"
          class="field-input"
          :value="node.data.operator ?? '+'"
          @change="onTextField('operator', $event)"
        >
          <option v-for="op in MATH_OPERATORS" :key="op" :value="op">{{ op }}</option>
        </select>

        <div class="field-header-row">
          <label class="field-label" :for="`${node.id}-left`">Left literal</label>
          <span v-if="isWired('left')" class="wired-pill">Wired</span>
        </div>
        <input
          :id="`${node.id}-left`"
          type="text"
          inputmode="decimal"
          class="field-input"
          placeholder="0"
          :disabled="isWired('left')"
          :value="numberDrafts.left"
          @input="onNumberField('left', $event)"
          @blur="onNumberBlur('left')"
        />

        <div class="field-header-row">
          <label class="field-label" :for="`${node.id}-right`">Right literal</label>
          <span v-if="isWired('right')" class="wired-pill">Wired</span>
        </div>
        <input
          :id="`${node.id}-right`"
          type="text"
          inputmode="decimal"
          class="field-input"
          placeholder="0"
          :disabled="isWired('right')"
          :value="numberDrafts.right"
          @input="onNumberField('right', $event)"
          @blur="onNumberBlur('right')"
        />
      </template>

      <template v-else-if="node.kind === 'if_else'">
        <label class="field-label" :for="`${node.id}-op`">Comparison operator</label>
        <select
          :id="`${node.id}-op`"
          class="field-input"
          :value="node.data.operator ?? '=='"
          @change="onTextField('operator', $event)"
        >
          <option v-for="op in COMPARE_OPERATORS" :key="op" :value="op">{{ op }}</option>
        </select>

        <div class="field-header-row">
          <label class="field-label" :for="`${node.id}-left`">Left literal</label>
          <span v-if="isWired('left')" class="wired-pill">Wired</span>
        </div>
        <input
          :id="`${node.id}-left`"
          type="text"
          inputmode="decimal"
          class="field-input"
          placeholder="0"
          :disabled="isWired('left')"
          :value="numberDrafts.left"
          @input="onNumberField('left', $event)"
          @blur="onNumberBlur('left')"
        />

        <div class="field-header-row">
          <label class="field-label" :for="`${node.id}-right`">Right literal</label>
          <span v-if="isWired('right')" class="wired-pill">Wired</span>
        </div>
        <input
          :id="`${node.id}-right`"
          type="text"
          inputmode="decimal"
          class="field-input"
          placeholder="0"
          :disabled="isWired('right')"
          :value="numberDrafts.right"
          @input="onNumberField('right', $event)"
          @blur="onNumberBlur('right')"
        />
      </template>

      <template v-else-if="node.kind === 'for'">
        <label class="field-label" :for="`${node.id}-name`">Loop variable</label>
        <input
          :id="`${node.id}-name`"
          type="text"
          class="field-input"
          placeholder="i"
          :value="node.data.name ?? ''"
          @input="onTextField('name', $event)"
        />

        <div class="field-header-row">
          <label class="field-label" :for="`${node.id}-from`">From literal</label>
          <span v-if="isWired('from')" class="wired-pill">Wired</span>
        </div>
        <input
          :id="`${node.id}-from`"
          type="text"
          inputmode="numeric"
          class="field-input"
          placeholder="1"
          :disabled="isWired('from')"
          :value="numberDrafts.from"
          @input="onNumberField('from', $event)"
          @blur="onNumberBlur('from')"
        />

        <div class="field-header-row">
          <label class="field-label" :for="`${node.id}-to`">To literal (inclusive)</label>
          <span v-if="isWired('to')" class="wired-pill">Wired</span>
        </div>
        <input
          :id="`${node.id}-to`"
          type="text"
          inputmode="numeric"
          class="field-input"
          placeholder="5"
          :disabled="isWired('to')"
          :value="numberDrafts.to"
          @input="onNumberField('to', $event)"
          @blur="onNumberBlur('to')"
        />
      </template>

      <template v-else-if="node.kind === 'output'">
        <div class="field-header-row">
          <label class="field-label" :for="`${node.id}-value`">Value literal</label>
          <span v-if="isWired('value')" class="wired-pill">Wired</span>
        </div>
        <input
          :id="`${node.id}-value`"
          type="text"
          inputmode="decimal"
          class="field-input"
          placeholder="0"
          :disabled="isWired('value')"
          :value="numberDrafts.value"
          @input="onNumberField('value', $event)"
          @blur="onNumberBlur('value')"
        />
      </template>
    </div>

    <div class="port-legend" role="group" aria-label="Block ports">
      <div v-if="spec.inputs.length > 0" class="port-column">
        <span
          v-for="port in spec.inputs"
          :key="`in-${port.name}`"
          :class="['port-chip', `port-chip--${port.family}`]"
        >
          <span aria-hidden="true">{{ port.family === "flow" ? "◆" : "●" }}</span>
          In: {{ port.label }}
          <span class="sr-only"> ({{ port.family }})</span>
        </span>
      </div>
      <div v-if="spec.outputs.length > 0" class="port-column port-column--out">
        <span
          v-for="port in spec.outputs"
          :key="`out-${port.name}`"
          :class="['port-chip', `port-chip--${port.family}`]"
        >
          Out: {{ port.label }}
          <span class="sr-only"> ({{ port.family }})</span>
          <span aria-hidden="true">{{ port.family === "flow" ? "◆" : "●" }}</span>
        </span>
      </div>
    </div>
  </div>
</template>

<style scoped>
.block-card {
  width: 224px;
  background: var(--color-surface);
  border: 2px solid var(--color-border);
  border-radius: var(--radius-md);
  padding: var(--space-2);
  display: flex;
  flex-direction: column;
  gap: var(--space-2);
  color: var(--color-text-primary);
  box-shadow: 0 2px 6px rgba(15, 23, 42, 0.1);
}

.block-card--selected {
  border-color: var(--color-accent);
  box-shadow: 0 0 0 3px rgba(29, 78, 216, 0.2);
}

.block-card--highlighted {
  border: 3px dashed var(--color-highlight-border);
  background: var(--color-highlight-bg);
}

.issue-badge {
  display: inline-flex;
  align-items: center;
  gap: 2px;
  padding: 1px 6px;
  border-radius: 999px;
  font-size: 0.7rem;
  font-weight: 700;
  color: var(--color-danger);
  background: var(--color-highlight-bg);
  border: 1px solid var(--color-danger);
}

.block-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-1);
  border-bottom: 1px solid var(--color-surface-subtle);
  padding-bottom: var(--space-1);
}

.block-heading {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  font-size: 0.92rem;
}

.block-badge--flow {
  color: var(--color-flow-port);
}

.block-badge--value {
  color: var(--color-value-port);
}

.block-actions {
  display: inline-flex;
  gap: 4px;
}

.block-action-btn {
  min-width: 28px;
  min-height: 28px;
  padding: 0 6px;
  font-size: 0.78rem;
  font-weight: 600;
}

.block-action-btn--delete {
  color: var(--color-danger);
  border-color: var(--color-danger);
}

.block-fields {
  display: flex;
  flex-direction: column;
  gap: 4px;
}

.block-hint {
  margin: 0;
  font-size: 0.8rem;
  color: var(--color-text-secondary);
}

.field-header-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 4px;
}

.field-label {
  font-size: 0.78rem;
  font-weight: 600;
  color: var(--color-text-secondary);
}

.field-input {
  min-height: 28px;
  padding: 2px 8px;
  border: 1px solid var(--color-border);
  border-radius: var(--radius-sm);
  background: var(--color-surface);
  color: var(--color-text-primary);
  font-size: 0.85rem;
}

.field-input:disabled {
  background: var(--color-surface-subtle);
  color: var(--color-text-secondary);
}

.wired-pill {
  display: inline-block;
  font-size: 0.72rem;
  font-weight: 700;
  padding: 1px 6px;
  border-radius: 999px;
  background: var(--color-value-port);
  color: var(--color-text-on-accent);
}

.port-legend {
  display: flex;
  justify-content: space-between;
  gap: var(--space-1);
  border-top: 1px solid var(--color-surface-subtle);
  padding-top: var(--space-1);
}

.port-column {
  display: flex;
  flex-direction: column;
  gap: 3px;
}

.port-column--out {
  margin-left: auto;
  align-items: flex-end;
}

.port-chip {
  font-size: 0.72rem;
  font-weight: 600;
  padding: 1px 6px;
  border-radius: 4px;
  color: var(--color-text-on-accent);
}

.port-chip--flow {
  background: var(--color-flow-port);
}

.port-chip--value {
  background: var(--color-value-port);
}
</style>
