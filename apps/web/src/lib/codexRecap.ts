import type { ScreenRows } from "./terminalScreen.ts";

export interface CodexRecap {
  summary: string;
  next?: string;
}

const RECAP = "  ↳ Recap: ";
const CONTINUATION = "           ";
const PROMPT = /^[›»](?: |$)/;
const COMPOSER_RULE = /^─+$/;
const FOOTER_HINT = /\besc (?:back|cancel|close|exit|dismiss)\b|\benter (?:select|submit|save|continue|open|resume)\b/;

export function parseCodexRecap(screen: Pick<ScreenRows, "baseY" | "getLine" | "length" | "viewportY">, rows: number): CodexRecap | null {
  const top = screen.baseY;
  if (screen.viewportY !== top) return null;
  let row = Math.min(top + rows, screen.length) - 1;
  const read = () => row >= top ? screen.getLine(row)?.translateToString(true).trimEnd() : undefined;
  let text = read();
  while (text === "") { row--; text = read(); }

  // The status can have a wrapped model line, shortcuts, and warnings.
  let statusRows = 0;
  while (text && !COMPOSER_RULE.test(text)) {
    if (++statusRows > 4 || /^\s*[›»↳•↑↓]/.test(text) || FOOTER_HINT.test(text)) return null;
    row--;
    const previous = read();
    if ((previous === "" || COMPOSER_RULE.test(previous ?? "")) && !text.startsWith("  ")) return null;
    text = previous;
  }
  if (statusRows === 0 || text === undefined) return null;
  while (text === "") { row--; text = read(); }

  const bottomRule = text && COMPOSER_RULE.test(text) ? text : undefined;
  if (bottomRule) { row--; text = read(); }
  if (text === undefined || !PROMPT.test(text) || /^[›»] +(?:\d+\.|\[[ x]\])/.test(text)) return null;
  row--;
  text = read();
  if (text !== (bottomRule ?? "")) return null;
  row--;
  text = read();
  while (text === "") { row--; text = read(); }

  const wraps: string[] = [];
  while (text?.startsWith(CONTINUATION)) {
    const part = text.slice(CONTINUATION.length);
    if (!/^\S/.test(part)) return null;
    wraps.push(part);
    row--;
    text = read();
  }
  if (!text?.startsWith(RECAP)) return null;
  const first = text.slice(RECAP.length);
  if (!/^\S/.test(first)) return null;
  row--;
  if (read()?.startsWith(RECAP)) return null;

  const summary = [first];
  let next: string[] | undefined;
  for (const part of wraps.reverse()) {
    if (part === "Next:" || part.startsWith("Next: ")) {
      if (next || part === "Next:") return null;
      next = [part.slice("Next: ".length)];
    } else {
      (next ?? summary).push(part);
    }
  }
  return next ? { summary: summary.join(" "), next: next.join(" ") } : { summary: summary.join(" ") };
}
