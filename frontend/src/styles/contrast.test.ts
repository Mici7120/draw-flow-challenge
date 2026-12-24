import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

function parseTokens(css: string): Record<string, string> {
  const map: Record<string, string> = {};
  for (const match of css.matchAll(/(--[a-z0-9-]+)\s*:\s*([^;]+);/gi)) {
    const key = match[1];
    const val = match[2];
    if (key && val) {
      map[key] = val.trim();
    }
  }
  return map;
}

function relativeLuminance(hex: string): number {
  const clean = hex.replace("#", "");
  const r = parseInt(clean.slice(0, 2), 16) / 255;
  const g = parseInt(clean.slice(2, 4), 16) / 255;
  const b = parseInt(clean.slice(4, 6), 16) / 255;
  const toLinear = (c: number) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
  return 0.2126 * toLinear(r) + 0.7152 * toLinear(g) + 0.0722 * toLinear(b);
}

function contrastRatio(fg: string, bg: string): number {
  const l1 = relativeLuminance(fg);
  const l2 = relativeLuminance(bg);
  const lighter = Math.max(l1, l2);
  const darker = Math.min(l1, l2);
  return (lighter + 0.05) / (darker + 0.05);
}

describe("WCAG 2.2 AA contrast tokens (AC-11)", () => {
  const css = readFileSync(resolve(__dirname, "tokens.css"), "utf8");
  const tokens = parseTokens(css);

  it("enforces >= 4.5:1 contrast for all normal text pairs", () => {
    const textPairs: Array<[string, string, string]> = [
      ["primary text on surface", "--color-text-primary", "--color-surface"],
      ["primary text on canvas", "--color-text-primary", "--color-canvas-bg"],
      ["secondary text on surface", "--color-text-secondary", "--color-surface"],
      ["secondary text on subtle surface", "--color-text-secondary", "--color-surface-subtle"],
      ["accent button text", "--color-text-on-accent", "--color-accent"],
      ["accent hover button text", "--color-text-on-accent", "--color-accent-hover"],
      ["flow port badge text", "--color-text-on-accent", "--color-flow-port"],
      ["value port badge text", "--color-text-on-accent", "--color-value-port"],
      ["danger button text", "--color-text-on-accent", "--color-danger"],
      ["danger hover button text", "--color-text-on-accent", "--color-danger-hover"],
      ["danger banner text", "--color-danger", "--color-danger-bg"],
      ["unsaved warning badge text", "--color-warning-text", "--color-warning-bg"],
      ["succeeded badge text", "--color-success-text", "--color-success-bg"],
      ["code gutter line number", "--color-code-gutter", "--color-code-bg"],
      ["syntax keyword on code bg", "--color-syntax-keyword", "--color-code-bg"],
      ["syntax builtin on code bg", "--color-syntax-builtin", "--color-code-bg"],
      ["syntax number on code bg", "--color-syntax-number", "--color-code-bg"],
      ["syntax string on code bg", "--color-syntax-string", "--color-code-bg"],
      ["syntax operator on code bg", "--color-syntax-operator", "--color-code-bg"],
      ["syntax identifier on code bg", "--color-syntax-identifier", "--color-code-bg"],
      ["syntax plain on code bg", "--color-syntax-plain", "--color-code-bg"],
      ["block error badge text", "--color-danger", "--color-highlight-bg"],
    ];

    for (const [label, fgVar, bgVar] of textPairs) {
      const fg = tokens[fgVar];
      const bg = tokens[bgVar];
      expect(fg, `missing token ${fgVar}`).toMatch(/^#[0-9a-f]{6}$/i);
      expect(bg, `missing token ${bgVar}`).toMatch(/^#[0-9a-f]{6}$/i);
      const ratio = contrastRatio(fg!, bg!);
      expect(ratio, `${label} (${fg} on ${bg}) ratio ${ratio.toFixed(2)}`).toBeGreaterThanOrEqual(
        4.5,
      );
    }
  });

  it("enforces >= 3:1 contrast for borders, ports, and focus ring UI components and >= 28px targets", () => {
    const uiPairs: Array<[string, string, string]> = [
      ["border on surface", "--color-border", "--color-surface"],
      ["muted border on surface", "--color-border-muted", "--color-surface"],
      ["focus ring on surface", "--color-focus-ring", "--color-surface"],
      ["focus ring on canvas", "--color-focus-ring", "--color-canvas-bg"],
      ["flow port on canvas", "--color-flow-port", "--color-canvas-bg"],
      ["value port on canvas", "--color-value-port", "--color-canvas-bg"],
      ["error highlight border on canvas", "--color-highlight-border", "--color-canvas-bg"],
      ["error highlight border on surface", "--color-highlight-border", "--color-surface"],
      ["succeeded border on surface", "--color-success-border", "--color-surface"],
    ];

    for (const [label, fgVar, bgVar] of uiPairs) {
      const fg = tokens[fgVar]!;
      const bg = tokens[bgVar]!;
      const ratio = contrastRatio(fg, bg);
      expect(ratio, `${label} (${fg} on ${bg}) ratio ${ratio.toFixed(2)}`).toBeGreaterThanOrEqual(
        3,
      );
    }

    const minSizePx = parseInt(tokens["--target-min-size"] ?? "0", 10);
    expect(minSizePx).toBeGreaterThanOrEqual(28);
  });
});
