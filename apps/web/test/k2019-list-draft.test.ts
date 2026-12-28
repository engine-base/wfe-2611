// K-2019「リストを取り込む」の、顧客リスト（CSV）を画面の中で行と列に分ける純粋な関数（features/V2/records/list-draft.ts）の試験。
//   テストの名前の頭の行 ID（K2019-UT-…）は 11_tickets/K-2019.md の行の表に 1 対 1 で結ぶ。
//   readList(bytes, fileName, maxRows) は口も AI も呼ばない。行と列に分ける所は今ある parseCsv（components/ai/artifact.tsx）を使う。
//   1 行目は列の名前・2 行目からが行。返すのは columns（列の名前）・lines（行の数）・rows（行ごとの値の並び）。
//   同じ会社をまとめる・下書きにするのは自分のAI（口 requestLedgerImportDraft）で、この関数はしない。maxRows は口の meta.import_max。
//   テストはチケットを作る人が書き、実装する人は変えない（D-128.125）
import { describe, expect, it } from "vitest";
import { LIST_MAX_BYTES, readList, type ListRead } from "../features/V2/records/list-draft";

const utf8 = (text: string): Uint8Array => new TextEncoder().encode(text);
const ok = (r: ListRead) => {
  if (!r.ok) throw new Error(`読めなかった：${r.reason}`);
  return r;
};
const CSV = [
  "会社名,担当,電話,最後に連絡した日",
  "あおば製作所,青木様,03-0000-0001,12/10",
  "北浜ロジスティクス,北村様,03-0000-0002,12/03",
  "さくら設計事務所,桜井様,03-0000-0003,11/28",
  "大地フーズ,大野様,03-0000-0004,11/20",
  "（株）北浜ロジスティクス,北村様,０３－００００－０００２,11/30",
  "ひかり印刷,光岡様,03-0000-0005,11/12",
  "大地フーズ株式会社,大野様,03-0000-0004,11/01",
  "やまと不動産,大和様,03-0000-0006,10/30",
].join("\r\n");

const MAX = 500;
const read = (text: string | Uint8Array, name = "a.csv", max = MAX) =>
  readList(typeof text === "string" ? utf8(text) : text, name, max);

describe("K-2019 顧客リストを行と列に分ける（list-draft）", () => {
  it("K2019-UT-001 読む：列の名前 4 つ・8 行・rows は 8 行ぶんの値の並び（1 列目が空の行も行として残る）", () => {
    const r = ok(read(CSV, "顧客リスト_2026.csv"));
    expect(r.columns).toEqual(["会社名", "担当", "電話", "最後に連絡した日"]);
    expect(r.lines).toBe(8);
    expect(r.rows).toHaveLength(8);
    expect(r.rows[0]).toEqual(["あおば製作所", "青木様", "03-0000-0001", "12/10"]);
    expect(r.rows[4]).toEqual(["（株）北浜ロジスティクス", "北村様", "０３－００００－０００２", "11/30"]);
    const blank = ok(read("会社名,担当\n,名前の無い行\nひかり印刷,光岡様"));
    expect(blank.lines).toBe(2);
    expect(blank.rows).toEqual([
      ["", "名前の無い行"],
      ["ひかり印刷", "光岡様"],
    ]);
  });

  it("K2019-UT-003 字の形：UTF-8（頭の印 BOM つきも）と Shift_JIS のどちらも読める。改行は CRLF・LF・最後の空の行。二重引用符の中のカンマと改行と二重引用符 2 つは 1 つの値", () => {
    const bom = new Uint8Array([0xef, 0xbb, 0xbf, ...utf8("会社名\nあおば製作所\n")]);
    expect(ok(read(bom))).toMatchObject({ columns: ["会社名"], lines: 1, rows: [["あおば製作所"]] });
    // 「会社名\nあおば」の Shift_JIS
    const sjis = new Uint8Array([0x89, 0xef, 0x8e, 0xd0, 0x96, 0xbc, 0x0a, 0x82, 0xa0, 0x82, 0xa8, 0x82, 0xce]);
    expect(ok(read(sjis))).toMatchObject({ columns: ["会社名"], rows: [["あおば"]] });
    const quoted = ok(read('会社名,メモ\r\n"さくら, 設計","1 行目\n2 行目"\r\n"通称 ""ひかり"" 印刷",x\r\n\r\n'));
    expect(quoted.lines).toBe(2);
    expect(quoted.rows).toEqual([
      ["さくら, 設計", "1 行目\n2 行目"],
      ['通称 "ひかり" 印刷', "x"],
    ]);
  });

  it("K2019-UT-004 行の扱い：全部の値が空（空白だけも）の行は数えない。値の前後の空白（全角も）は落とす。列の数が足りない行は空の字で埋め、多い分は切る", () => {
    const r = ok(
      read("会社名,担当,電話\n　あおば製作所　, 青木様 ,03\n,,\n　, ,\nひかり印刷\nやまと不動産,大和様,06,余り"),
    );
    expect(r.lines).toBe(3);
    expect(r.rows).toEqual([
      ["あおば製作所", "青木様", "03"],
      ["ひかり印刷", "", ""],
      ["やまと不動産", "大和様", "06"],
    ]);
  });

  it("K2019-UT-005 断る：Excel（名前の終わりが .xlsx・.xls か、中身が zip の頭）は excel／名前の終わりが .csv でない・中身に NUL は notCsv／列の名前だけ・空・値の在る行が 0 は empty／渡した上限＋1 行は tooMany（上限ちょうどは読める）／2 MB を超えたら tooBig（ちょうどは読める）", () => {
    const zip = new Uint8Array([0x50, 0x4b, 0x03, 0x04, 0x00]);
    expect(read("会社名\nあおば", "顧客.xlsx")).toEqual({ ok: false, reason: "excel" });
    expect(read("会社名\nあおば", "顧客.XLS")).toEqual({ ok: false, reason: "excel" });
    expect(read(zip, "顧客.csv")).toEqual({ ok: false, reason: "excel" });
    expect(read("会社名\nあおば", "顧客.pdf")).toEqual({ ok: false, reason: "notCsv" });
    expect(read("会社名\nあおば", "顧客")).toEqual({ ok: false, reason: "notCsv" });
    expect(read(new Uint8Array([0x61, 0x00, 0x62]), "顧客.csv")).toEqual({ ok: false, reason: "notCsv" });
    for (const text of ["", "会社名,担当", "会社名,担当\r\n", "会社名\n,\n　, "])
      expect(read(text, "顧客.csv"), JSON.stringify(text)).toEqual({ ok: false, reason: "empty" });
    const rows = (n: number) => ["会社名", ...Array.from({ length: n }, (_, i) => `会社 ${i + 1}`)].join("\n");
    expect(ok(read(rows(MAX), "顧客.CSV")).rows).toHaveLength(MAX);
    expect(read(rows(MAX + 1), "顧客.csv")).toEqual({ ok: false, reason: "tooMany" });
    // 上限は渡した値で決まる（コードに数を持たない）
    expect(ok(read(rows(3), "顧客.csv", 3)).lines).toBe(3);
    expect(read(rows(4), "顧客.csv", 3)).toEqual({ ok: false, reason: "tooMany" });
    expect(LIST_MAX_BYTES).toBe(2 * 1024 * 1024);
    const head = "会社名\nあおば\n";
    const fit = utf8(head + "x".repeat(LIST_MAX_BYTES - utf8(head).length)); // 大きさは字の数でなくバイトで数える
    expect(fit.length).toBe(LIST_MAX_BYTES);
    expect(read(fit, "顧客.csv").ok).toBe(true);
    expect(read(head + "x".repeat(LIST_MAX_BYTES - utf8(head).length + 1), "顧客.csv")).toEqual({
      ok: false,
      reason: "tooBig",
    });
  });
});
