// K-2064 台帳・段階・項目・選び肢の名前の確かめ（features/V2/ledger-def/names.ts）の単体の試験。ブラウザ・口は使わない。
//   行 ID（K2064-UT-…）は 11_tickets/K-2064.md の行の表に 1 対 1 で結ぶ
import { describe, expect, it } from "vitest";
import { cleanOptions, nameError, optionsError } from "../features/V2/ledger-def/names";

describe("K-2064 名前と選ぶ物の確かめ", () => {
  it("K2064-UT-001 名前：前後の空白を落として 1 字から上限まで・同じ名前は断る", () => {
    expect(nameError(" 提案 ", ["見積"], 40)).toBeUndefined();
    expect(nameError("　", [], 40)).toBe("名前を入れてください");
    expect(nameError("𠮷".repeat(40), [], 40)).toBeUndefined();
    expect(nameError("あ".repeat(41), [], 40)).toBe("名前は 40 字までで入れてください");
    expect(nameError("見積 ", ["見積"], 40)).toBe("同じ名前がすでにあります");
  });
  it("K2064-UT-002 選ぶ物：空の行は数えない・0 個・上限・字数・重なりを断る", () => {
    expect(cleanOptions([" A ", "", "B"])).toEqual(["A", "B"]);
    expect(optionsError(["A", "", "B"], 30, 40)).toBeUndefined();
    expect(optionsError(["", " "], 30, 40)).toBe("選ぶ物を 1 つ以上入れてください");
    expect(optionsError(["A", "B", "C"], 2, 40)).toBe("選ぶ物は 2 個までです");
    expect(optionsError(["あ".repeat(41)], 30, 40)).toBe("選ぶ物は 40 字までで入れてください");
    expect(optionsError(["A", "A "], 30, 40)).toBe("同じ選ぶ物があります");
  });
});
