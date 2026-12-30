// K-2067「チケットを CSV で取り込む」の、画面の中で CSV を読む・列を合わせる・断りを文にする純粋な関数の試験。
//   行 ID（K2067-UN-0xx）は 11_tickets/K-2067.md の表と 1 対 1。読む所（csv-read.ts）は台帳の取り込みと共通（そちらは k2019-list-draft.test.ts も見る）
import { describe, expect, it } from "vitest";
import { csvText, isImportAnswer, refusalText } from "../features/F4/ticket-import/answer";
import { FIELDS, autoMap, isBacklog, mappingNames, toLines } from "../features/F4/ticket-import/columns";
import { CSV_MAX_BYTES, readCsv, type CsvRead } from "../features/V2/csv-read";

const utf8 = (text: string): Uint8Array => new TextEncoder().encode(text);
const read = (src: string | Uint8Array, name = "a.csv", max: number | null = null): CsvRead =>
  readCsv(typeof src === "string" ? utf8(src) : src, name, max);
const ok = (r: CsvRead) => {
  if (!r.ok) throw new Error(`読めなかった：${r.reason}`);
  return r;
};
const BACKLOG = [
  "ID",
  "キー",
  "種別ID",
  "種別",
  "件名",
  "詳細",
  "状態",
  "優先度",
  "マイルストーン",
  "担当者ID",
  "担当者",
  "親課題キー",
  "開始日",
  "期限日",
  "予定時間",
  "実績時間",
];

describe("K-2067 CSV を読む", () => {
  it("K2067-UN-001 字の形：UTF-8（頭の印つきも）と Excel の Shift_JIS が読める。引用符の中のカンマ・改行・二重引用符は 1 つの値", () => {
    const sjis = new Uint8Array([0x8c, 0x8f, 0x96, 0xbc, 0x0d, 0x0a, 0x8c, 0xa9, 0x90, 0xcf]); // 「件名\r\n見積」
    expect(ok(read(sjis))).toMatchObject({ columns: ["件名"], rows: [{ line: 2, cells: ["見積"] }] });
    const bom = new Uint8Array([0xef, 0xbb, 0xbf, ...utf8("件名\n見積")]);
    expect(ok(read(bom)).columns).toEqual(["件名"]);
    const quoted = ok(read('件名,詳細\r\n"見積, 送付","1 行目\n2 行目"\r\n"""急ぎ""",x\r\n'));
    expect(quoted.rows.map((r) => r.cells)).toEqual([
      ["見積, 送付", "1 行目\n2 行目"],
      ['"急ぎ"', "x"],
    ]);
  });

  it("K2067-UN-002 行の番号：表計算で開いた時の番号。空の行と、1 行目より前の空の行も数え、空の行は取り込まない", () => {
    expect(ok(read("件名\n一\n\n,\n二\n")).rows).toEqual([
      { line: 2, cells: ["一"] },
      { line: 5, cells: ["二"] },
    ]);
    expect(ok(read("\n件名\n一")).rows).toEqual([{ line: 3, cells: ["一"] }]);
  });

  it("K2067-UN-003 読めない物：Excel・CSV でない・空・2 MB 超は訳を返し、その文が在る。行の数は、上限を渡さなければ断らない（上限は口が決める）", () => {
    const why = (r: CsvRead) => (r.ok ? null : r.reason);
    expect(why(read("件名\n一", "a.xlsx"))).toBe("excel");
    expect(why(read("件名\n一", "a.txt"))).toBe("notCsv");
    expect(why(read("件名\n"))).toBe("empty");
    expect(why(read(new Uint8Array(CSV_MAX_BYTES + 1).fill(0x61)))).toBe("tooBig");
    const many = ["件名", ...Array.from({ length: 1001 }, (_, i) => `t${i}`)].join("\n");
    expect(ok(read(many)).rows).toHaveLength(1001);
    expect(why(read(many, "a.csv", 1000))).toBe("tooMany");
    for (const r of ["excel", "notCsv", "empty", "tooMany", "tooBig"] as const) expect(csvText(r)).not.toBe("");
  });
});

describe("K-2067 列を合わせる", () => {
  it("K2067-UN-004 Backlog の書き出し：列の名前で見分け、題名・本文・期限・親のキーなどを自動で当てる（ID の列には当てない）。無い項目は使わない", () => {
    expect(isBacklog(BACKLOG)).toBe(true);
    expect(isBacklog(["題名", "担当者", "期限"])).toBe(false);
    const names = mappingNames(BACKLOG, autoMap(BACKLOG));
    expect(names).toEqual({
      title: "件名",
      kind: "種別",
      assignee: "担当者",
      due_on: "期限日",
      start_on: "開始日",
      stage: "状態",
      priority: "優先度",
      estimate_hours: "予定時間",
      milestone: "マイルストーン",
      body: "詳細",
      key: "キー",
      parent_key: "親課題キー",
    });
  });

  it("K2067-UN-005 ほかの CSV：よくある名前（題名・担当・締切・Title など。全角・大文字・前後の空白を問わない）を先に当てる。1 つの列を 2 つの項目に当てない。知らない名前は当てない", () => {
    const m = autoMap(["　ＴＩＴＬＥ", "担当", "締切", "メモ"]);
    expect(m).toMatchObject({ title: 0, assignee: 1, due_on: 2, body: null, kind: null });
    const all = FIELDS.flatMap((f) => f.names.map((n) => n.normalize("NFKC").toLowerCase()));
    expect(new Set(all).size).toBe(all.length);
  });

  it("K2067-UN-006 送る形：合わせた列の値だけを、行の番号つきで送る。空の値は送らない。名前の無い列は「3 列目」と呼ぶ", () => {
    const r = ok(read("題名,担当,,余り\n見積,,本文の字,x\n請求,佐藤,,y"));
    const m = { ...autoMap(r.columns), body: 2 };
    expect(toLines(r.rows, m)).toEqual([
      { line: 2, title: "見積", body: "本文の字" },
      { line: 3, title: "請求", assignee: "佐藤" },
    ]);
    expect(mappingNames(r.columns, m)).toEqual({ title: "題名", assignee: "担当", body: "3 列目" });
  });
});

describe("K-2067 口の答え", () => {
  it("K2067-UN-007 断りの文：422 は欄の文（行の数の上限など）・正本に在る番号は正本の文・無ければ口の文。形の違う答えは読まない", () => {
    const err = (o: object) => ({
      ok: false as const,
      status: 422,
      kind: "invalid" as const,
      code: "validation_failed",
      message: null,
      fields: {},
      retryAfterSec: null,
      body: {},
      ...o,
    });
    expect(refusalText(err({ fields: { rows: "一度に取り込めるのは 200 件までです" } }))).toBe(
      "一度に取り込めるのは 200 件までです",
    );
    expect(refusalText(err({ status: 409, kind: "conflict", code: "E-IMP-001" }))).toContain("古くなりました");
    expect(refusalText(err({ status: 413, kind: "too_large", code: "X", message: "送る内容が大きすぎます" }))).toBe(
      "送る内容が大きすぎます",
    );
    const row = { line: 2, title: "見積", ok: true, reason: null, notes: [] };
    const answer = { id: "a", ok_count: 1, error_count: 0, rows: [row] };
    expect(isImportAnswer(answer)).toBe(true);
    expect(isImportAnswer({ ...answer, rows: [{ ...row, notes: null }] })).toBe(false);
    expect(isImportAnswer(null)).toBe(false);
  });
});
