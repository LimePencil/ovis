import { describe, expect, test } from "bun:test";
import { parseCodexRecap } from "./codexRecap.ts";

const prompt = [
  "",
  "",
  "› Ask Codex to do anything",
  "",
  "  GPT-6.3-Astra high fast · ~/demo · Context 69% used",
  "  ← for agents · ? for shortcuts                      ⚠ 1 warning · f2 to view",
];

function parse(lines: readonly string[], baseY = 0, viewportY = baseY) {
  return parseCodexRecap({
    baseY,
    viewportY,
    length: lines.length,
    getLine: (row) => lines[row] === undefined ? undefined : {
      length: lines[row].length,
      getCell: () => undefined,
      isWrapped: false,
      translateToString: () => lines[row]!,
    },
  }, lines.length - baseY);
}

describe("Codex's live recap", () => {
  test("joins the visible summary and next-step wraps", () => {
    expect(parse([
      "• The changes are ready.",
      "",
      "  ↳ Recap: The report includes",
      "           the latest results.",
      "           Next: Review the revisions",
      "           with the team.",
      ...prompt,
    ])).toEqual({
      summary: "The report includes the latest results.",
      next: "Review the revisions with the team.",
    });
  });

  test("reads a recap beside a typed draft and a custom status", () => {
    expect(parse([
      "  ↳ Recap: The report is ready.",
      "",
      "» Add a chart for December",
      "",
      "  ~/demo",
      " ",
    ])).toEqual({ summary: "The report is ready." });
  });

  test("accepts wrapped status text below the composer", () => {
    expect(parse([
      "  ↳ Recap: The report is ready.",
      ...prompt.slice(0, -1),
      " · Main [default]",
      prompt.at(-1)!,
    ])).toEqual({ summary: "The report is ready." });
  });

  test.each([0, 1])("reads a recap above matching composer rules with %i blank rows before the status", (blankRows) => {
    expect(parse([
      "  ↳ Recap: The report is ready.",
      "",
      "────────",
      prompt[2]!,
      "────────",
      ...Array<string>(blankRows).fill(""),
      ...prompt.slice(4),
    ])).toEqual({ summary: "The report is ready." });
  });

  test("rejects mismatched composer rules", () => {
    expect(parse([
      "  ↳ Recap: The report is ready.",
      "",
      "───────",
      prompt[2]!,
      "────────",
      ...prompt.slice(4),
    ])).toBeNull();
  });

  test.each([
    ["a newer request", ["› Check the figures", "", "  Working (esc to interrupt)"]],
    ["a newer answer", ["› Check the figures", "", "• The figures match."]],
    ["an intervening line", ["  An unrelated footer"]],
    ["a second adjacent recap", ["  ↳ Recap: Repeated recap."]],
    ["ambiguous next steps", ["           Next: One thing.", "           Next: Another thing."]],
  ] as const)("rejects %s between the recap and the composer", (_reason, intervening) => {
    expect(parse(["  ↳ Recap: An old report.", ...intervening, ...prompt])).toBeNull();
  });

  test("ignores composer text that mentions the recap label", () => {
    expect(parse(["", ...prompt.slice(0, 2), "›   ↳ Recap: Draft text", ...prompt.slice(3)])).toBeNull();
  });

  test("rejects pickers and overlays with a prompt-like field", () => {
    expect(parse(["  ↳ Recap: The report is ready.", "", "› 1. Select model", "", "  GPT-6.3-Astra · ~/demo"])).toBeNull();
    expect(parse(["  ↳ Recap: The report is ready.", ...prompt, "  Type to find · full transcript · esc cancel"])).toBeNull();
  });

  test("only looks at the live screen", () => {
    const lines = ["  ↳ Recap: An old report.", ...prompt];
    expect(parse(lines, 1)).toBeNull();
    expect(parse([...lines, ...lines], lines.length, 0)).toBeNull();
  });
});
