import { describe, expect, it } from "bun:test";

import { autoTabLabel, customTabLabel, sidebarAgentTitle, tabLabel } from "./tabName.ts";

const t = (key: string, vars?: Record<string, string | number>): string => key.replace("{n}", String(vars?.["n"]));

describe("tab names", () => {
  it("reads a tab herdr names by its number as Tab n", () => {
    expect(tabLabel({ label: "2", number: 2 }, t)).toBe("Tab 2");
    expect(tabLabel({ label: "", number: 3 }, t)).toBe("Tab 3");
    expect(customTabLabel({ label: " 2 ", number: 2 })).toBeNull();
  });

  it("keeps a given name, trimmed", () => {
    expect(tabLabel({ label: " build ", number: 2 }, t)).toBe("build");
    expect(customTabLabel({ label: "build", number: 2 })).toBe("build");
  });

  it("follows the tab's place once a tab before it closed: herdr relabels it and keeps its number", () => {
    // tab 1 of two closed: herdr reports { number: 2, label: "1" } for the one left
    expect(customTabLabel({ label: "1", number: 2 }, 1)).toBeNull();
    expect(tabLabel({ label: "1", number: 2 }, t, 1)).toBe("Tab 1");
    expect(tabLabel({ label: "7", number: 2 }, t, 1)).toBe("7");
  });

  it("keeps a numeric custom name when its stable number differs from its place", () => {
    const tab = { label: " 123 ", number: 123 };
    expect(customTabLabel(tab, 123)).toBeNull();
    expect(customTabLabel(tab, 2)).toBe("123");
    expect(tabLabel({ label: "3", number: 3 }, t, 2)).toBe("3");
  });

  it("treats an empty label as herdr's automatic name", () => {
    expect(customTabLabel({ label: "", number: 3 }, 2)).toBeNull();
    expect(tabLabel({ label: "", number: 3 }, t, 2)).toBe("Tab 2");
  });

  describe("a label from the first message (#2019)", () => {
    const panes = [{ pane_id: "w1:p2", terminal_id: "term_b" }];
    const labels = { "w1:p2|term_b": "Fix the login redirect…" };

    it("names a tab herdr names by its number", () => {
      for (const label of ["2", ""]) expect(autoTabLabel({ label, number: 2 }, panes, "local", labels)).toBe("Fix the login redirect…");
    });

    it("never covers a name someone gave the tab, an agent's name included", () => {
      for (const label of ["build", "claude", "claude-2", "3"]) expect(autoTabLabel({ label, number: 2 }, panes, "local", labels)).toBeNull();
    });

    it("reads the label of this PC's pane on its terminal only", () => {
      expect(autoTabLabel({ label: "2", number: 2 }, panes, "pc-2", labels)).toBeNull();
      expect(autoTabLabel({ label: "2", number: 2 }, [{ pane_id: "w1:p2", terminal_id: "term_new" }], "local", labels)).toBeNull();
      expect(autoTabLabel({ label: "2", number: 2 }, panes, "pc-2", { "remote:pc-2:w1%3Ap2|term_b": "Ship it" })).toBe("Ship it");
    });
  });

  describe("an agent's own name for its conversation (#2637)", () => {
    const tab = { label: "2", number: 2 };
    const labels = { "w1:p2|term_b": "Fix the login redirect\u2026" };
    const pane = (fields: Record<string, string | null>) => ({ pane_id: "w1:p2", terminal_id: "term_b", agent: "codex", cwd: "/Users/me/app", ...fields });

    it("names the tab over its first message", () => {
      const thread = pane({ terminal_title_stripped: "Fix login footer overlap | app" });
      expect(autoTabLabel(tab, [thread], "local", labels)).toBe("Fix login footer overlap");
      expect(autoTabLabel(tab, [thread], "local", { "w1:p2|term_b": "@/work/app/paste-42.png" })).toBe("Fix login footer overlap");
      expect(autoTabLabel(tab, [pane({ agent: "claude", terminal_title_stripped: "\u2733 Review the parser" })], "local", labels)).toBe("Review the parser");
      expect(autoTabLabel(tab, [pane({ title: "Retry budget", terminal_title_stripped: "Other thread | app" })], "local", labels)).toBe("Retry budget");
      expect(autoTabLabel(tab, [pane({ label: "Payments", terminal_title_stripped: "Other thread | app" })], "local", labels)).toBe("Payments");
      expect(autoTabLabel(tab, [pane({ terminal_title_stripped: "Investigate the flaky retry test in CI | app" })], "local", {})).toBe("Investigate the flaky\u2026");
      expect(autoTabLabel(tab, [pane({ terminal_title_stripped: "Codex login failure | app" })], "local", labels)).toBe("Codex login failure");
      expect(autoTabLabel(tab, [pane({ agent: "omp", title: "\u03c0 \u280b Review parser" })], "local", labels)).toBe("Review parser");
      expect(autoTabLabel(tab, [pane({ terminal_title_stripped: "Code | app" })], "local", labels)).toBe("Code");
      expect(autoTabLabel(tab, [pane({ label: "/api" })], "local", labels)).toBe("/api");
    });

    it.each([
      ["Fix footer", "Fix footer"],
      ["Investigate the flaky retry test in CI", "Investigate the flaky\u2026"],
    ] as const)("removes the upload from the full sidebar title and short tab name for %s", (title, short) => {
      const upload = "@/Users/me/Library/Mobile Documents/.ovis/paste-20261104-101500-0a1b2c3d.png";
      const thread = pane({ title: "codex", terminal_title_stripped: `${upload} ${title} | app` });
      expect({
        sidebar: sidebarAgentTitle(thread, "codex", "local", labels)?.title,
        tab: autoTabLabel(tab, [thread], "local", labels),
      }).toEqual({ sidebar: `${title} | app`, tab: short });
    });

    it.each([
      ["app-review | app", "app-review"],
      ["\u280b app-review | app", "app-review"],
      ["| app-review | app", "app-review"],
      ["| Review the parser", "Review the parser"],
      ["/ app-review | app", "app-review"],
      ["Compare a | b | app | 01234567-abcd-7012-9876-abcde...", "Compare a | b"],
      ["01234567-abcd-7012-9876-abcdef123456 | app-review | app", "app-review"],
      ["Fix 01234567-abcd-7012-9876-abcde... | app", "Fix 01234567-abcd-7012-9\u2026"],
      ["app-review", "app-review"],
      ["\u280b app-review", "app-review"],
      ["app-v2", "app-v2"],
      ["payments | app", "payments"],
    ] as const)("keeps the Codex title %s over the first message in the sidebar and tab", (title, expected) => {
      const thread = pane({ title, terminal_title: title, terminal_title_stripped: title });
      expect({
        sidebarFallback: sidebarAgentTitle(thread, title, "local", labels)?.learned,
        tab: autoTabLabel(tab, [thread], "local", labels),
      }).toEqual({ sidebarFallback: false, tab: expected });
    });

    it.each([
      [" | api-server", null, null],
      ["| api-server", "/work/app", null],
      ["\u280b | api-server", "/work/app", null],
      ["api-server", "/work/api-server/packages/web", null],
      ["\u280b api-server", null, null],
      ["\u280b api-server", "/work/app", "C:\\work\\api-server\\packages\\web"],
      ["\u280b 01234567-abcd-7012-9876-abcdef123456 | app", "/work/app", null],
      ["01234567-abcd-7012-9876-abcde... | app", "/work/app", null],
      ["api-server | 01234567-abcd-7012-9876-abcde...", "/work/api-server/packages/web", null],
      [" | api-server | 01234567-abcd-7012-9876-abcdef123456", "/work/api-server/packages/web", null],
      ["01234567-abcd-7012-9876-abcdef123456 | api-server", "/work/api-server/packages/web", null],
      ["/ /work/api-server", "/work/app", null],
      ["01234567-ABCD-7012-9876-ABCDEF123456", "/work/app", null],
      ["\u280b 01234567-ABCD-7012-9876-ABCDE...", "/work/app", null],
      ["codex-wrapper", "/work/app", null],
      ["npm-run", "/work/app", null],
    ] as const)("keeps the first message for a Codex project, thread ID or command %s", (title, cwd, foreground_cwd) => {
      const thread = pane({ title, terminal_title: title, cwd, foreground_cwd });
      expect(autoTabLabel(tab, [thread], "local", labels)).toBe("Fix the login redirect\u2026");
    });

    it("prefers the Codex thread to a launcher but keeps a separate pane name", () => {
      const terminal_title = "app-review | app";
      expect(autoTabLabel(tab, [pane({ title: "codex-wrapper", terminal_title })], "local", labels)).toBe("app-review");
      expect(autoTabLabel(tab, [pane({ title: "Review billing", terminal_title })], "local", labels)).toBe("Review billing");
    });

    it.each([
      "[ ! ] Action Required | app",
      "[ . ] Action Required | app",
      "\u280b [ ! ] Action Required | app",
      "01234567-abcd-7012-9876-abcdef123456 | [ ! ] Action Required | app",
      "\u280b",
      "codex",
      " | app",
      "app",
      "01234567-abcd-7012-9876-abcdef123456 | app",
      "@/Users/me/.ovis/paste-20261104-101500-0a1b2c3d.png | app",
    ])("keeps the Codex conversation while the terminal shows %s", (terminal_title) => {
      const title = "Review billing | app";
      const thread = pane({ title, terminal_title });
      expect({
        sidebar: sidebarAgentTitle(thread, title, "local", labels)?.title,
        agent: sidebarAgentTitle({ ...thread, title: terminal_title }, title, "local", labels)?.title,
        tab: autoTabLabel(tab, [thread], "local", labels),
      }).toEqual({ sidebar: title, agent: title, tab: "Review billing" });
    });

    it("ignores both blinking Codex statuses when the reported and terminal titles differ", () => {
      const title = "[ ! ] Action Required | app";
      const thread = pane({ title, terminal_title: "[ . ] Action Required | app" });
      expect(sidebarAgentTitle(thread, title, "local", labels)).toEqual({ title: "Fix the login redirect\u2026", learned: true });
      expect(autoTabLabel(tab, [thread], "local", labels)).toBe("Fix the login redirect\u2026");
      const named = { ...thread, title: "Review billing | app" };
      expect(sidebarAgentTitle(named, title, "local", labels)?.title).toBe("Review billing | app");
    });

    it.each([
      ["Review billing | app", "api", "api-review"],
      ["app-v2", "app", "app-review"],
      ["app-v2 | app", "app", "app-review"],
      ["Previous task | app", "app", "app-review"],
      ["node | app", "app", "Review the parser"],
      ["codex-wrapper", "codex", "Review the parser"],
    ] as const)("prefers a live Codex title over %s in the pane or agent title", (title, folder, expected) => {
      const terminal_title = `${expected} | ${folder}`;
      const thread = pane({ title, cwd: `/work/${folder}`, terminal_title });
      expect({
        sidebar: sidebarAgentTitle(thread, "codex", "local", labels)?.title,
        agent: sidebarAgentTitle({ ...thread, title: "node" }, title, "local", labels)?.title,
        tab: autoTabLabel(tab, [thread], "local", labels),
      }).toEqual({ sidebar: terminal_title, agent: terminal_title, tab: expected });
    });

    it("leaves the first message's label where the agent's title only says which agent runs where", () => {
      for (const [agent, title] of [["claude", "\u2733 Claude Code"], ["codex", "codex"], ["codex", "codex --yolo"], ["codex", " | app"], ["omp", "\u03c0 \u280b app"], ["codex", "/Users/me/app"], ["codex", "/Users/me/other"], ["codex", "~/app"], ["claude", "claude --resume 3f2a"], ["codex", "codex resume 12345"], ["codex", "cd '/Users/me/app' && codex resume 12345"], ["hermes", "/usr/local/bin/hermes chat"], ["opencode", "opencode run --model gpt"], ["codex", "\u280b"], ["codex", null], ["codex", "node"], ["claude", "zsh"]] as const) {
        expect(autoTabLabel(tab, [pane({ agent, terminal_title_stripped: title })], "local", labels)).toBe("Fix the login redirect\u2026");
      }
      expect(autoTabLabel(tab, [pane({ cwd: null })], "local", {})).toBeNull();
      expect(autoTabLabel(tab, [pane({ agent: "omp", title: "\u03c0 \u280b app" })], "local", labels)).toBe("Fix the login redirect\u2026");
    });

    it("never takes the terminal title of an agent that says its state there, not the conversation", () => {
      for (const [agent, title] of [["droid", "Factory Droid"], ["cursor", "Cursor Agent"], ["omp", "\u03c0 \u280b Review parser"]] as const) {
        expect(autoTabLabel(tab, [pane({ agent, terminal_title_stripped: title })], "local", labels)).toBe("Fix the login redirect\u2026");
        // herdr-core reports the terminal title as the pane's title too
        expect(autoTabLabel(tab, [pane({ agent, title, terminal_title: title })], "local", labels)).toBe("Fix the login redirect\u2026");
      }
      expect(autoTabLabel(tab, [pane({ title: "Fix footer | app", terminal_title: "Fix footer | app" })], "local", labels)).toBe("Fix footer");
    });

    it("never shows an attachment's path an earlier version learned", () => {
      for (const old of ["@/Users/example/Library/\u2026", "See @/Users/example/Library/\u2026"]) expect(autoTabLabel(tab, [pane({})], "local", { "w1:p2|term_b": old })).toBeNull();
    });

    it("never names a shell's tab by its title, nor covers a name someone gave the tab", () => {
      expect(autoTabLabel(tab, [pane({ agent: null, terminal_title_stripped: "vim notes.md" })], "local", {})).toBeNull();
      expect(autoTabLabel({ label: "build", number: 2 }, [pane({ terminal_title_stripped: "Fix login footer overlap | app" })], "local", labels)).toBeNull();
    });
  });

  describe("sidebar fallback from the first message", () => {
    const labels = { "w1:p2|term_b": "Fix the login redirect\u2026" };
    const pane = (fields: Record<string, string | null> = {}) => ({
      pane_id: "w1:p2", terminal_id: "term_b", agent: "agy", cwd: "/Users/me/app", ...fields,
    });

    it("falls back to the learned label when an agent has no conversation title of its own", () => {
      for (const [agent, own] of [
        ["agy", "agy"],
        ["agy", "Antigravity"],
        ["agy", "cd '/Users/me/app' && agy --conversation "],
        ["agy", "agy --conversation 123"],
        ["claude", "\u2733 Claude Code"],
        ["codex", "codex --yolo"],
        ["codex", " | app"],
        ["omp", "\u03c0 \u280b app"],
        ["agy", "app"],
        ["agy", "/Users/me/app"],
        ["agy", "~/app"],
        ["agy", "w1:p2"],
        ["agy", ""],
      ] as const) {
        expect(sidebarAgentTitle(pane({ agent }), own, "local", labels)).toEqual({ title: "Fix the login redirect\u2026", learned: true });
      }
      // Status-only and branding terminal titles match TabStrip's autoTabLabel fallback too.
      for (const [agent, title] of [
        ["droid", "Factory Droid"],
        ["cursor", "Cursor Agent"],
        ["omp", "\u03c0 \u280b Review parser"],
      ] as const) {
        expect(sidebarAgentTitle(pane({ agent, title, terminal_title: title }), title, "local", labels)).toEqual({ title: "Fix the login redirect\u2026", learned: true });
      }
    });

    it("keeps manual labels, real conversation titles, shell panes, and rejects attachment paths", () => {
      expect(sidebarAgentTitle(pane({ label: "agy" }), "agy", "local", labels)).toEqual({ title: "agy", learned: false });
      for (const [agent, title] of [
        ["codex", "Investigate flaky retry | app"],
        ["claude", "\u2733 Review the parser"],
        ["claude", "Code"],
        ["omp", "\u03c0 \u280b Review parser"],
      ] as const) {
        expect(sidebarAgentTitle(pane({ agent, title, terminal_title: agent === "omp" ? null : title }), title, "local", labels)).toEqual({ title, learned: false });
      }
      expect(sidebarAgentTitle(pane({ agent: null }), "zsh", "local", labels)).toBeNull();
      expect(sidebarAgentTitle(pane(), "agy", "local", { "w1:p2|term_b": "@/Users/me/.ovis/paste-20261208-090000-0a1b2c3d.png" })).toBeNull();
      expect(sidebarAgentTitle(pane(), "agy", "other", labels)).toBeNull();
    });
  });
});
