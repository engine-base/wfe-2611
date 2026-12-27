// K-2019「リストを取り込む」の、顧客リスト（CSV）を画面の中で読んで下書きにする純な関数（features/V2/records/list-draft.ts）の試験。
//   テストの名前の頭の行 ID（K2019-UT-…）は 11_tickets/K-2019.md の行の表に 1 対 1 で結ぶ。
//   readList(bytes, fileName) は口も AI も呼ばない。行と列に分ける所は今ある parseCsv（components/ai/artifact.tsx）を使う。1 行目は列の名前・2 行目からが顧客・1 列目が 1 件の名前。行の番号は列の名前の行を除いて 1 から。
//   同じ会社（（株）・株式会社・全角と半角・空白・大文字と小文字をそろえた名前が同じ）は、先に出た行の名前で 1 件にまとめる。
//   テストはチケットを作る人が書き、実装する人は変えない（D-128.125）
import { describe, expect, it } from "vitest";
import {
  LIST_MAX_BYTES,
  LIST_MAX_ROWS,
  readList,
  sameCompanyKey,
  type ListRead,
} from "../features/V2/records/list-draft";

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

describe("K-2019 顧客リストを読んで下書きにする（list-draft）", () => {
  it("K2019-UT-001 読む：列の名前 4 つ・8 行・下書き 6 件（先に出た順・先に出た行の名前）・まとめる 2 組（行の番号は列の名前の行を除いて 1 から）", () => {
    const r = ok(readList(utf8(CSV), "顧客リスト_2026.csv"));
    expect(r.columns).toEqual(["会社名", "担当", "電話", "最後に連絡した日"]);
    expect(r.lines).toBe(8);
    expect(r.drafts).toEqual([
      { title: "あおば製作所", lines: [1] },
      { title: "北浜ロジスティクス", lines: [2, 5] },
      { title: "さくら設計事務所", lines: [3] },
      { title: "大地フーズ", lines: [4, 7] },
      { title: "ひかり印刷", lines: [6] },
      { title: "やまと不動産", lines: [8] },
    ]);
    expect(r.merges).toEqual([
      { lines: [2, 5], titles: ["北浜ロジスティクス", "（株）北浜ロジスティクス"] },
      { lines: [4, 7], titles: ["大地フーズ", "大地フーズ株式会社"] },
    ]);
  });

  it("K2019-UT-002 同じ会社の見分け：（株）・㈱・株式会社・有限会社・合同会社（前でも後ろでも）・全角と半角・空白・大文字と小文字をそろえて比べる。名前の違う会社はまとめない", () => {
    const same = ["北浜ロジスティクス", "（株）北浜ロジスティクス", "(株)北浜ロジスティクス", "㈱北浜ロジスティクス", "株式会社 北浜ロジスティクス", "北浜ロジスティクス株式会社", "北浜　ロジスティクス"];
    for (const name of same) expect(sameCompanyKey(name), name).toBe(sameCompanyKey("北浜ロジスティクス"));
    expect(sameCompanyKey("ＡＢＣ商事")).toBe(sameCompanyKey("abc商事"));
    expect(sameCompanyKey("有限会社やまと")).toBe(sameCompanyKey("やまと"));
    expect(sameCompanyKey("やまと合同会社")).toBe(sameCompanyKey("やまと"));
    expect(sameCompanyKey("北浜ロジスティクス")).not.toBe(sameCompanyKey("北浜ロジ"));
    expect(sameCompanyKey("大地フーズ")).not.toBe(sameCompanyKey("大地フード"));
    // 会社の印だけの名前は、消して空にしない（元の名前で比べる）
    expect(sameCompanyKey("株式会社")).not.toBe("");
  });

  it("K2019-UT-003 字の形：UTF-8（頭の印 BOM つきも）と Shift_JIS のどちらも読める。改行は CRLF・LF・最後の空の行。二重引用符の中のカンマと改行と「\"\"」は 1 つの値", () => {
    const bom = new Uint8Array([0xef, 0xbb, 0xbf, ...utf8("会社名\nあおば製作所\n")]);
    expect(ok(readList(bom, "a.csv"))).toMatchObject({ columns: ["会社名"], lines: 1, drafts: [{ title: "あおば製作所", lines: [1] }] });
    // 「会社名\nあおば」の Shift_JIS
    const sjis = new Uint8Array([0x89, 0xef, 0x8e, 0xd0, 0x96, 0xbc, 0x0a, 0x82, 0xa0, 0x82, 0xa8, 0x82, 0xce]);
    expect(ok(readList(sjis, "a.csv"))).toMatchObject({ columns: ["会社名"], drafts: [{ title: "あおば", lines: [1] }] });
    const quoted = ok(readList(utf8('会社名,メモ\r\n"さくら, 設計","1 行目\n2 行目"\r\n"通称 ""ひかり"" 印刷",x\r\n\r\n'), "a.csv"));
    expect(quoted.lines).toBe(2);
    expect(quoted.drafts.map((d) => d.title)).toEqual(["さくら, 設計", '通称 "ひかり" 印刷']);
  });

  it("K2019-UT-004 行の扱い：1 列目が空（空白だけも）の行は下書きにしないが行の番号は進む。名前は前後の空白（全角も）を落とし、200 字を超えた分は切る", () => {
    const r = ok(readList(utf8(`会社名,担当\n　あおば製作所　,青木様\n,名前の無い行\n　,空白だけ\n${"あ".repeat(201)},長い\nひかり印刷,光岡様`), "a.csv"));
    expect(r.lines).toBe(5);
    expect(r.drafts.map((d) => d.lines)).toEqual([[1], [4], [5]]);
    expect(r.drafts[0]!.title).toBe("あおば製作所");
    expect(r.drafts[1]!.title).toBe("あ".repeat(200));
    expect(r.merges).toEqual([]);
  });

  it("K2019-UT-005 断る：Excel（名前の終わりが .xlsx・.xls か、中身が zip の頭）は excel／名前の終わりが .csv でない・中身に NUL は notCsv／列の名前だけ・空・名前の在る行が 0 は empty／501 行は tooMany（500 行は読める）／2 MB を超えたら tooBig（ちょうどは読める）", () => {
    const zip = new Uint8Array([0x50, 0x4b, 0x03, 0x04, 0x00]);
    expect(readList(utf8("会社名\nあおば"), "顧客.xlsx")).toEqual({ ok: false, reason: "excel" });
    expect(readList(utf8("会社名\nあおば"), "顧客.XLS")).toEqual({ ok: false, reason: "excel" });
    expect(readList(zip, "顧客.csv")).toEqual({ ok: false, reason: "excel" });
    expect(readList(utf8("会社名\nあおば"), "顧客.pdf")).toEqual({ ok: false, reason: "notCsv" });
    expect(readList(utf8("会社名\nあおば"), "顧客")).toEqual({ ok: false, reason: "notCsv" });
    expect(readList(new Uint8Array([0x61, 0x00, 0x62]), "顧客.csv")).toEqual({ ok: false, reason: "notCsv" });
    for (const text of ["", "会社名,担当", "会社名,担当\r\n", "会社名\n,青木様\n　,x"])
      expect(readList(utf8(text), "顧客.csv"), JSON.stringify(text)).toEqual({ ok: false, reason: "empty" });
    const rows = (n: number) => ["会社名", ...Array.from({ length: n }, (_, i) => `会社 ${i + 1}`)].join("\n");
    expect(LIST_MAX_ROWS).toBe(500);
    expect(ok(readList(utf8(rows(500)), "顧客.CSV")).drafts).toHaveLength(500);
    expect(readList(utf8(rows(501)), "顧客.csv")).toEqual({ ok: false, reason: "tooMany" });
    expect(LIST_MAX_BYTES).toBe(2 * 1024 * 1024);
    const head = "会社名\nあおば\n";
    const fit = utf8(head + "x".repeat(LIST_MAX_BYTES - head.length));
    expect(fit.length).toBe(LIST_MAX_BYTES);
    expect(readList(fit, "顧客.csv").ok).toBe(true);
    expect(readList(utf8(head + "x".repeat(LIST_MAX_BYTES - head.length + 1)), "顧客.csv")).toEqual({ ok: false, reason: "tooBig" });
  });
});
