// K-2065：題名を押して窓を開いてよい押し方の分け方（lib/plain-click.ts）。行は 11_tickets/K-2065.md
import { describe, expect, it } from "vitest";
import { isPlainClick } from "@/lib/plain-click";

const click = { button: 0, metaKey: false, ctrlKey: false, shiftKey: false, altKey: false };

describe("K2065-UT-001 窓を開いてよい押し方", () => {
  it("主のボタンと、ボタン無し（指）は開く", () => {
    expect(isPlainClick(click)).toBe(true);
    expect(isPlainClick({ ...click, button: -1 })).toBe(true);
  });
  it("中・右のボタンと修飾キーつきは、リンクのまま移す", () => {
    for (const other of [{ button: 1 }, { button: 2 }, { metaKey: true }, { ctrlKey: true }, { shiftKey: true }])
      expect(isPlainClick({ ...click, ...other })).toBe(false);
    expect(isPlainClick({ ...click, altKey: true })).toBe(false);
  });
});
