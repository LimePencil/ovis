import { agentDisplayName } from "../../../../packages/protocol/agent-names.ts";
import { CODEX_TITLE_ID } from "../../../../packages/protocol/pane-title.ts";
import type { HerdrTab, PaneInfo } from "../../../../packages/protocol/protocol.ts";
import { customTabLabel } from "../../../../packages/protocol/tab-name.ts";
import { codexThreadTitle, folderName, shortPathTitle, stripPaneChrome } from "./paneName.ts";
import { pasteFolder } from "./pasteFolders.ts";
import { attachmentTabLabel, shortTabLabel, stripTabAttachments, tabLabelKey } from "./tabLabels.ts";

export { customTabLabel };

/** herdr names a tab by its place until it is renamed: the strip says so in words. */
export function tabLabel(tab: Pick<HerdrTab, "label" | "number">, t: (key: string, vars?: Record<string, string | number>) => string, place: number = tab.number): string {
  return customTabLabel(tab, place) ?? t("Tab {n}", { n: place });
}

type TabPane = Pick<PaneInfo, "pane_id" | "terminal_id" | "agent" | "display_agent" | "label" | "title" | "cwd" | "foreground_cwd" | "terminal_title" | "terminal_title_stripped">;

const words = (text: string | null | undefined): string[] => text?.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? [];

function commandLine(text: string, kind: string): boolean {
  const segment = text.split(/(?:&&|\|\||;)/).at(-1)?.trim() ?? text;
  const first = segment.split(/\s/, 1)[0] ?? "";
  return first === kind || first.endsWith(`/${kind}`) || first.endsWith(`\\${kind}`);
}

function agentTitleParts(title: string, kind: string) {
  const text = stripPaneChrome(title, kind, true);
  if (kind !== "codex") return { title, thread: text, hasProject: false };
  const items = text.replace(/^[\u2800-\u28ff\u25cf|/\\*-]\s+/u, "");
  const prefix = title.slice(0, title.length - items.length);
  const content = items.split(" | ").filter((item) => !CODEX_TITLE_ID.test(item.trim())).join(" | ");
  const thread = codexThreadTitle(content);
  return { title: prefix + content, thread, hasProject: thread !== content };
}

function conversationTitle(
  raw: string,
  kind: string,
  pane: Partial<Pick<TabPane, "display_agent" | "cwd" | "foreground_cwd">>,
  terminal: boolean,
): { title: string; text: string } | null {
  const { title, thread, hasProject } = agentTitleParts(raw, kind);
  const bare = thread.trim();
  if (bare === "" || shortPathTitle(bare) !== bare) return null;
  if (kind === "codex" && (bare.startsWith("| ") || /^\[ [!.] \] /.test(bare))) return null;
  const clean = bare.replace(/^[^\p{L}\p{N}@]+/u, "");
  const named = words(clean);
  if (named.length === 0 || commandLine(clean, kind)) return null;
  const paths = [pane.cwd, pane.foreground_cwd];
  const folder = paths.flatMap((path) => path ? words(folderName(path)) : []);
  if (kind === "codex" && !hasProject && paths.some((path) => path?.split(/[\\/]/).includes(clean))) return null;
  if (!hasProject && /^[a-z0-9._-]+$/.test(clean)) {
    if (kind !== "codex" || !terminal || !/^[a-z0-9]+(?:-[a-z0-9]+)+$/.test(clean)) return null;
    if (!named.some((word) => folder.includes(word))) return null;
  }
  const agent = words(kind);
  const said = new Set([...agent, ...words(pane.display_agent), ...folder]);
  if (named.every((word) => said.has(word) || (word === "code" && named.some((other) => agent.includes(other))))) return null;
  const product = words(agentDisplayName(kind));
  if (product.length > 0 && product.every((word) => named.includes(word))) {
    const productSet = new Set([...product, ...folder]);
    if (named.every((word) => productSet.has(word))) return null;
  }
  return { title: title.trim(), text: clean };
}

/**
 * The agents whose terminal title names the conversation: Codex's "<thread> | <folder>", Claude
 * Code's "\u2733 <topic>". Another agent's says what it is doing ("\u03c0 \u280b app"), which names no tab.
 */
const CONVERSATION_TITLES: ReadonlySet<string> = new Set(["codex", "claude"]);

function agentPaneTitle(pane: Partial<TabPane>, uploadFolder?: string, agentTitle?: string | null): { title: string; short: string } | null {
  const kind = pane.agent;
  if (!kind) return null;
  const label = pane.label?.trim();
  if (label) return { title: label, short: label };
  const candidate = (raw: string | null | undefined, terminal: boolean) => {
    if (!raw || raw.trim() === pane.pane_id) return null;
    const name = conversationTitle(raw, kind, pane, terminal);
    if (!name) return null;
    const short = shortTabLabel(name.text, uploadFolder);
    if (short === null) return null;
    const title = attachmentTabLabel(name.title) ? stripTabAttachments(name.title, uploadFolder) : name.title;
    return { title, short };
  };
  const terminal = CONVERSATION_TITLES.has(kind) ? candidate(pane.terminal_title_stripped ?? pane.terminal_title, true) : null;
  for (const title of [agentTitle, pane.title]) {
    const isTerminalTitle = title === pane.terminal_title || title === pane.terminal_title_stripped;
    if (!title || isTerminalTitle) continue;
    if (kind === "codex" && terminal && codexThreadTitle(title) !== title) continue;
    const name = candidate(title, false);
    if (name) return name;
  }
  return terminal;
}

export function agentPaneName(pane: Partial<TabPane>, uploadFolder?: string): string | null {
  return agentPaneTitle(pane, uploadFolder)?.short ?? null;
}

export function sidebarAgentTitle(
  pane: Partial<TabPane> & Pick<PaneInfo, "pane_id" | "terminal_id">,
  agentTitle: string | null | undefined,
  machineId: string,
  labels: Readonly<Record<string, string>> | null,
  canonicalAgent?: string | null,
): { title: string; learned: boolean } | null {
  const kind = pane.agent?.trim() || canonicalAgent?.trim();
  if (!kind) return null;
  const own = agentPaneTitle({ ...pane, agent: kind }, pasteFolder(machineId), agentTitle);
  if (own) return { title: own.title, learned: false };
  const learned = labels?.[tabLabelKey(machineId, pane)]?.trim();
  return learned && !attachmentTabLabel(learned) ? { title: learned, learned: true } : null;
}

/**
 * The label a tab takes from its agent's own name for its conversation (`agentPaneName`), else from
 * its first message (lib/tabLabels.ts): only while herdr names it by its number, never over a name
 * someone gave it (Rename tab, the New tab dialog's Name, a script, an agent's name typed as one).
 * `panes` are the tab's, in the order whose label wins; null when none has one. The tab's hover
 * stays its pane's title.
 */
export function autoTabLabel(tab: Pick<HerdrTab, "label" | "number">, panes: readonly TabPane[], machineId: string, labels: Readonly<Record<string, string>>, place: number = tab.number): string | null {
  if (customTabLabel(tab, place) !== null) return null;
  for (const pane of panes) {
    const learned = labels[tabLabelKey(machineId, pane)];
    const label = agentPaneName(pane, pasteFolder(machineId)) ?? (learned && !attachmentTabLabel(learned) ? learned : null);
    if (label) return label;
  }
  return null;
}
