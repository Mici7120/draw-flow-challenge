<script setup lang="ts">
import { computed } from "vue";
import type { RunStatus } from "../api/programClient";
import {
  formatPythonNumber,
  quotePythonString,
  tokenizePythonLine,
  type PythonToken,
} from "../domain/pythonPreview";
import { BLOCK_CATALOG } from "../domain/programModel";
import type { EditorWorkspace } from "../state/useEditorWorkspace";

const props = defineProps<{ workspace: EditorWorkspace }>();
const emit = defineEmits<{
  (e: "focus-block", blockId: string): void;
  (e: "close-panel"): void;
}>();

const highlightedLines = computed<PythonToken[][]>(() => {
  const preview = props.workspace.codePreview.value;
  if (preview.status !== "valid" || !preview.code) {
    return [];
  }
  return preview.code.split("\n").map((line) => tokenizePythonLine(line));
});

const sortedVariables = computed<Array<[string, string]>>(() => {
  const vars = props.workspace.runResult.value?.variables;
  if (!vars) {
    return [];
  }
  return Object.entries(vars)
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([name, val]) => [
      name,
      typeof val === "string" ? quotePythonString(val) : formatPythonNumber(val),
    ]);
});

const canCopy = computed(
  () =>
    props.workspace.codePreview.value.status === "valid" &&
    props.workspace.codePreview.value.code.length > 0,
);

const canClear = computed(
  () =>
    props.workspace.runResult.value !== null ||
    props.workspace.isRunOutdated.value ||
    props.workspace.highlightedBlockIds.value.length > 0,
);

function statusMeta(status: RunStatus): { label: string; icon: string; cssClass: string } {
  switch (status) {
    case "succeeded":
      return { label: "Succeeded", icon: "✓", cssClass: "badge-succeeded" };
    case "timeout":
      return { label: "Timed out", icon: "⏱", cssClass: "badge-warning" };
    case "resource_limit":
      return { label: "Resource limit reached", icon: "⚠", cssClass: "badge-warning" };
    case "runtime_error":
    default:
      return { label: "Runtime error", icon: "✕", cssClass: "badge-error" };
  }
}

function blockDisplayName(blockId: string): string {
  const node = props.workspace.graph.value.nodes.find((n) => n.id === blockId);
  if (!node) {
    return blockId;
  }
  const spec = BLOCK_CATALOG[node.kind];
  return node.data.name ? `${spec.label} (${node.data.name})` : `${spec.label} (${blockId})`;
}

async function handleCopy(): Promise<void> {
  const code = props.workspace.codePreview.value.code;
  if (!canCopy.value || !code) {
    return;
  }
  const clipboard = typeof navigator !== "undefined" ? navigator.clipboard : undefined;
  if (!clipboard || typeof clipboard.writeText !== "function") {
    props.workspace.reportCopyStatus(
      "error",
      "Clipboard is unavailable in this browser. Select the code to copy it manually.",
    );
    return;
  }
  try {
    await clipboard.writeText(code);
    props.workspace.reportCopyStatus("success", "Copied Python code to clipboard.");
  } catch {
    props.workspace.reportCopyStatus(
      "error",
      "Could not copy Python code. Check clipboard permissions and try again.",
    );
  }
}

function handleIssueClick(blockId: string): void {
  props.workspace.highlightBlock(blockId);
  emit("focus-block", blockId);
}

async function handleRun(): Promise<void> {
  const result = await props.workspace.runProgram();
  if (result === null && props.workspace.highlightedBlockIds.value[0]) {
    emit("focus-block", props.workspace.highlightedBlockIds.value[0]);
  }
}
</script>

<template>
  <aside
    v-if="workspace.isCodePanelOpen.value"
    id="code-run-panel"
    class="code-run-panel"
    aria-label="Code and run"
  >
    <div class="panel-header">
      <h2 class="panel-title">Code &amp; Run</h2>
      <button
        type="button"
        class="panel-close-btn"
        aria-label="Close code and run panel"
        @click="emit('close-panel')"
      >
        Close
      </button>
    </div>

    <div class="panel-actions" role="group" aria-label="Code and run actions">
      <button
        type="button"
        class="btn-primary run-btn"
        :disabled="workspace.isRunning.value"
        :aria-busy="workspace.isRunning.value ? 'true' : undefined"
        @click="handleRun"
      >
        <span aria-hidden="true">{{ workspace.isRunning.value ? "◌" : "▶" }}</span>
        {{ workspace.isRunning.value ? "Running…" : "Run" }}
      </button>
      <button type="button" :disabled="!canCopy" @click="handleCopy">Copy</button>
      <button
        type="button"
        :disabled="!canClear || workspace.isRunning.value"
        @click="workspace.clearRunResults()"
      >
        Clear
      </button>
    </div>

    <p
      v-if="workspace.copyStatus.value"
      class="copy-feedback"
      :class="workspace.copyStatus.value.kind === 'error' ? 'feedback-error' : 'feedback-success'"
      :role="workspace.copyStatus.value.kind === 'error' ? 'alert' : 'status'"
    >
      <span aria-hidden="true">{{ workspace.copyStatus.value.kind === "error" ? "⚠" : "✓" }}</span>
      {{ workspace.copyStatus.value.message }}
    </p>

    <div class="panel-scroll">
      <section class="panel-section" aria-label="Generated Python code">
        <h3 class="section-heading">Python (read-only)</h3>

        <p v-if="workspace.codePreview.value.status === 'empty'" class="empty-hint">
          No executable statements yet — connect a block after Start.
        </p>

        <div
          v-else-if="workspace.codePreview.value.status === 'invalid'"
          class="validation-box"
          role="region"
          aria-label="Validation issues"
        >
          <p class="validation-summary">
            <span aria-hidden="true">⚠</span>
            Fix {{ workspace.codePreview.value.issues.length }}
            {{ workspace.codePreview.value.issues.length === 1 ? "issue" : "issues" }} before
            running:
          </p>
          <ul class="validation-list">
            <li
              v-for="(issue, idx) in workspace.codePreview.value.issues"
              :key="`${issue.block_id ?? 'graph'}-${issue.code}-${idx}`"
              class="validation-item"
            >
              <button
                v-if="issue.block_id"
                type="button"
                class="validation-jump-btn"
                @click="handleIssueClick(issue.block_id)"
              >
                <span class="jump-block-name">{{ blockDisplayName(issue.block_id) }}</span>
                <span class="jump-message">{{ issue.message }}</span>
              </button>
              <span v-else class="validation-plain">{{ issue.message }}</span>
            </li>
          </ul>
        </div>

        <pre
          v-else
          class="code-surface"
          tabindex="0"
          aria-label="Generated Python 3.12 code"
        ><code><span
          v-for="(lineTokens, lineIdx) in highlightedLines"
          :key="lineIdx"
          class="code-line"
        ><span class="line-number" aria-hidden="true">{{ lineIdx + 1 }}</span><span class="line-content"><span
            v-for="(tok, tokIdx) in lineTokens"
            :key="tokIdx"
            :class="`tok-${tok.kind}`"
          >{{ tok.text }}</span></span></span></code></pre>
      </section>

      <section class="panel-section" aria-label="Execution results">
        <div class="section-header-row">
          <h3 class="section-heading">Results</h3>
          <div class="status-badges">
            <span
              v-if="workspace.runResult.value"
              class="status-badge"
              :class="statusMeta(workspace.runResult.value.status).cssClass"
            >
              <span aria-hidden="true">{{
                statusMeta(workspace.runResult.value.status).icon
              }}</span>
              {{ statusMeta(workspace.runResult.value.status).label }}
            </span>
            <span
              v-if="workspace.isRunOutdated.value && workspace.runResult.value"
              class="status-badge badge-warning"
            >
              <span aria-hidden="true">●</span> Outdated
            </span>
          </div>
        </div>

        <p v-if="workspace.isRunOutdated.value && workspace.runResult.value" class="outdated-note">
          Results are from an earlier edit. Run again to update.
        </p>

        <p v-if="workspace.isRunning.value && !workspace.runResult.value" class="empty-hint">
          Running program…
        </p>

        <p v-else-if="!workspace.runResult.value" class="empty-hint">
          Run your program to see output and variables.
        </p>

        <template v-else>
          <div v-if="workspace.runResult.value.error" class="run-error-box" role="alert">
            <span aria-hidden="true">⚠</span>
            <span>{{ workspace.runResult.value.error.message }}</span>
          </div>

          <div
            v-if="
              workspace.runResult.value.status !== 'succeeded' &&
              workspace.runResult.value.python_code
            "
            class="result-block"
          >
            <h4 class="sub-heading">Executed Python</h4>
            <pre class="code-surface executed-snapshot" tabindex="0"><code>{{
              workspace.runResult.value.python_code
            }}</code></pre>
          </div>

          <div class="result-block">
            <div class="sub-heading-row">
              <h4 class="sub-heading">Output</h4>
              <span
                v-if="workspace.runResult.value.output_truncated"
                class="status-badge badge-warning"
              >
                <span aria-hidden="true">⚠</span> Output truncated
              </span>
            </div>
            <p
              v-if="
                workspace.runResult.value.output_truncated &&
                workspace.runResult.value.truncation_notice
              "
              class="truncation-note"
              role="note"
            >
              {{ workspace.runResult.value.truncation_notice }}
            </p>
            <pre
              v-if="workspace.runResult.value.output.length > 0"
              class="output-surface"
              tabindex="0"
              aria-label="Printed output"
              >{{ workspace.runResult.value.output }}</pre>
            <p v-else class="empty-hint">No printed output.</p>
          </div>

          <div class="result-block">
            <h4 class="sub-heading">Variables</h4>
            <table
              v-if="sortedVariables.length > 0"
              class="variables-table"
              aria-label="Final variables"
            >
              <thead>
                <tr>
                  <th scope="col">Name</th>
                  <th scope="col">Value</th>
                </tr>
              </thead>
              <tbody>
                <tr v-for="[name, val] in sortedVariables" :key="name">
                  <td class="var-name">{{ name }}</td>
                  <td class="var-value">{{ val }}</td>
                </tr>
              </tbody>
            </table>
            <p v-else class="empty-hint">No variables assigned.</p>
          </div>
        </template>
      </section>
    </div>
  </aside>
</template>

<style scoped>
.code-run-panel {
  width: 340px;
  flex: 0 0 340px;
  display: flex;
  flex-direction: column;
  background: var(--color-surface);
  border-left: 1px solid var(--color-border);
  min-height: 0;
  overflow: hidden;
}

.panel-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: var(--space-3);
  border-bottom: 1px solid var(--color-border-muted);
}

.panel-title {
  margin: 0;
  font-size: 0.95rem;
  font-weight: 700;
  color: var(--color-text-primary);
}

.panel-actions {
  display: flex;
  gap: var(--space-2);
  padding: var(--space-2) var(--space-3);
  border-bottom: 1px solid var(--color-border-muted);
  flex-wrap: wrap;
}

.run-btn {
  display: inline-flex;
  align-items: center;
  gap: 6px;
}

.copy-feedback {
  margin: 0;
  padding: var(--space-2) var(--space-3);
  font-size: 0.82rem;
  font-weight: 600;
  border-bottom: 1px solid var(--color-border-muted);
}

.feedback-success {
  background: var(--color-success-bg);
  color: var(--color-success-text);
}

.feedback-error {
  background: var(--color-danger-bg);
  color: var(--color-danger);
}

.panel-scroll {
  flex: 1 1 auto;
  overflow-y: auto;
  padding: var(--space-3);
  display: flex;
  flex-direction: column;
  gap: var(--space-4);
}

.panel-section {
  display: flex;
  flex-direction: column;
  gap: var(--space-2);
}

.section-header-row,
.sub-heading-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-2);
  flex-wrap: wrap;
}

.section-heading {
  margin: 0;
  font-size: 0.85rem;
  font-weight: 700;
  text-transform: uppercase;
  letter-spacing: 0.03em;
  color: var(--color-text-secondary);
}

.sub-heading {
  margin: 0;
  font-size: 0.82rem;
  font-weight: 700;
  color: var(--color-text-primary);
}

.status-badges {
  display: flex;
  gap: 6px;
  flex-wrap: wrap;
}

.status-badge {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  padding: 2px 8px;
  border-radius: 999px;
  font-size: 0.75rem;
  font-weight: 700;
  border: 1px solid currentColor;
}

.badge-succeeded {
  background: var(--color-success-bg);
  color: var(--color-success-text);
}

.badge-warning {
  background: var(--color-warning-bg);
  color: var(--color-warning-text);
}

.badge-error {
  background: var(--color-danger-bg);
  color: var(--color-danger);
}

.empty-hint,
.outdated-note,
.truncation-note {
  margin: 0;
  font-size: 0.85rem;
  color: var(--color-text-secondary);
  line-height: 1.4;
}

.outdated-note,
.truncation-note {
  color: var(--color-warning-text);
  background: var(--color-warning-bg);
  border: 1px solid var(--color-warning-text);
  border-radius: var(--radius-sm);
  padding: var(--space-2);
}

.code-surface,
.output-surface {
  margin: 0;
  padding: var(--space-2) var(--space-3);
  border-radius: var(--radius-sm);
  border: 1px solid var(--color-border-muted);
  background: var(--color-code-bg);
  color: var(--color-text-primary);
  font-family: var(--font-mono);
  font-size: 0.84rem;
  line-height: 1.5;
  overflow-x: auto;
  white-space: pre;
}

.code-line {
  display: flex;
  gap: var(--space-2);
}

.line-number {
  min-width: 1.8ch;
  text-align: right;
  user-select: none;
  color: var(--color-code-gutter);
}

.tok-keyword {
  color: var(--color-syntax-keyword);
  font-weight: 700;
}

.tok-builtin {
  color: var(--color-syntax-builtin);
  font-weight: 600;
}

.tok-number {
  color: var(--color-syntax-number);
}

.tok-string {
  color: var(--color-syntax-string);
}

.tok-operator {
  color: var(--color-syntax-operator);
  font-weight: 600;
}

.tok-identifier {
  color: var(--color-syntax-identifier);
}

.tok-plain {
  color: var(--color-syntax-plain);
}

.validation-box,
.run-error-box {
  background: var(--color-danger-bg);
  border: 1px solid var(--color-danger);
  border-radius: var(--radius-sm);
  padding: var(--space-2);
  color: var(--color-danger);
}

.run-error-box {
  display: flex;
  gap: 6px;
  font-size: 0.85rem;
  font-weight: 600;
}

.validation-summary {
  margin: 0 0 var(--space-2);
  font-size: 0.84rem;
  font-weight: 700;
}

.validation-list {
  list-style: none;
  margin: 0;
  padding: 0;
  display: flex;
  flex-direction: column;
  gap: var(--space-1);
}

.validation-jump-btn {
  width: 100%;
  text-align: left;
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 2px;
  padding: var(--space-2);
  background: var(--color-surface);
  color: var(--color-danger);
  border: 1px solid var(--color-danger);
  font-size: 0.82rem;
}

.validation-jump-btn:hover {
  background: var(--color-surface-subtle);
}

.jump-block-name {
  font-weight: 700;
}

.jump-message {
  font-weight: 400;
  color: var(--color-text-primary);
}

.validation-plain {
  display: block;
  font-size: 0.82rem;
  padding: var(--space-1);
}

.result-block {
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.variables-table {
  width: 100%;
  border-collapse: collapse;
  font-family: var(--font-mono);
  font-size: 0.84rem;
}

.variables-table th,
.variables-table td {
  text-align: left;
  padding: 6px 8px;
  border: 1px solid var(--color-border-muted);
}

.variables-table th {
  background: var(--color-surface-subtle);
  color: var(--color-text-primary);
  font-family: var(--font-sans);
  font-weight: 700;
}

.var-name {
  color: var(--color-syntax-identifier);
  font-weight: 600;
}

.var-value {
  color: var(--color-syntax-number);
}
</style>
