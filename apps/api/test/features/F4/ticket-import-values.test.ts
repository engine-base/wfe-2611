// K-2067「チケットを CSV で取り込む」の、DB に触らない所の試験（日付・時間・名前の比べ方・親子の並べ方）。行 ID（K2067-UN-1xx）は 11_tickets/K-2067.md の表と 1 対 1
import { describe, expect, it } from "vitest";
import { ROW_FIELDS, type ImportRow } from "../../../src/features/F4/ticket-import/input.js";
import { familyOf } from "../../../src/features/F4/ticket-import/resolve.js";
import { nameKey, readDate, readHours } from "../../../src/features/F4/ticket-import/values.js";

const row = (line: number, key = "", parent = ""): ImportRow => ({
  ...(Object.fromEntries(ROW_FIELDS.map((f) => [f, ""])) as Omit<ImportRow, "line">),
  line,
  key,
  parent_key: parent,
});

describe("K-2067 CSV の値の読み方", () => {
  it("K2067-UN-101 日付：2026/1/5・2026-01-05・2026.1.5・2026年1月5日・20260105・時刻つき・全角を同じ日に読む。暦に無い日・月日だけ・ほかの字は読まない", () => {
    for (const s of [
      "2026/1/5",
      "2026-01-05",
      "2026.1.5",
      "2026年1月5日",
      "20260105",
      "2026/01/05 10:30:00",
      "2026-01-05T00:00:00Z",
      "２０２６／１／５",
      " 2026/1/5 ",
    ])
      expect(readDate(s), s).toBe("2026-01-05");
    for (const s of ["", "2026/2/30", "2026/13/1", "1/5", "来週", "46027"]) expect(readDate(s), s).toBeNull();
    expect(readDate("2028/2/29")).toBe("2028-02-29");
  });

  it("K2067-UN-102 予定時間：時間の数を分にする（1.5 → 90・2時間 → 120・3h → 180・0 → 0）。負の数・時刻・ほかの字は読まない", () => {
    expect(["1.5", "2時間", "3h", "0", "２"].map(readHours)).toEqual([90, 120, 180, 0, 120]);
    expect(["-1", "1:30", "半日", ""].map(readHours)).toEqual([null, null, null, null]);
  });

  it("K2067-UN-103 名前の比べ方：全角と半角・大文字と小文字・空白の違いは同じ。ほかの字は違う", () => {
    expect(new Set(["高本 聖斗", "高本　聖斗", "高本聖斗", " 高本 聖斗 "].map(nameKey)).size).toBe(1);
    expect(nameKey("ＱＡ")).toBe(nameKey("qa"));
    expect(nameKey("高本")).not.toBe(nameKey("高木"));
  });

  it("K2067-UN-104 親子の並べ方：子が先に書いてあっても親が先になる。重なるキーは 2 つ目を外し、輪になる親子は 1 か所だけ切る。深い親子でも落ちない", () => {
    const f = familyOf([row(2, "C", "B"), row(3, "B", "A"), row(4, "A"), row(5, "a"), row(6, "", "NONE")]);
    expect(f.order).toEqual([2, 1, 0, 3, 4]);
    expect(f.parentAt).toEqual([1, 2, null, null, null]);
    expect([...f.twice]).toEqual([[3, "キー「a」が 4 行目と重なっています"]]);
    const ring = familyOf([row(2, "X", "Y"), row(3, "Y", "X"), row(4, "Z", "Z")]);
    expect([...ring.order].sort()).toEqual([0, 1, 2]);
    expect(ring.loop.size).toBe(2);
    expect(ring.loop.has(2)).toBe(true);
    const deep = Array.from({ length: 20_000 }, (_, i) => row(i + 2, `K${i}`, `K${i + 1}`));
    expect(familyOf(deep).order[0]).toBe(19_999);
  });
});
