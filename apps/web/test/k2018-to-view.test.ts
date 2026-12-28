// K-2018「台帳の形 /settings/ledgers」の単体の試験（画面の外の、決まった形だけ）：
//   口 listLedgerDefs の答え → 部品の値（features/V2/ledger-def/to-view.ts の toSets・typeText・adviceOf・pickLedger）。ブラウザ・口は使わない。
//   行 ID は 11_tickets/K-2018.md の表。テストはチケットを作る人が書き、実装する人は変えない（D-128.125）
import { describe, expect, it } from "vitest";
import { adviceOf, pickLedger, toSets, typeText } from "../features/V2/ledger-def/to-view";

const TYPES = [
  { key: "text", label: "文字", has_options: false },
  { key: "select", label: "選択", has_options: true },
  { key: "rating", label: "評価", has_options: false },
];
const field = (name: string, type: string, options: string[] | null = null) => ({
  id: `f-${name}`,
  key: `f_${name}`,
  name,
  type,
  required: false,
  options,
  role: null,
  position: 1,
});
const def = (id: string, name: string, group: { id: string; name: string; color: string } | null, count: number) => ({
  id,
  name,
  version: 1,
  group,
  count,
  can_edit: true,
  stages: [{ id: `${id}-s1`, name: "受注", color_key: "green", done: true, position: 1 }],
  fields: [field("確度", "text")],
  layouts: ["board", "list"],
  list_columns: [],
  summary: [],
  fills: [] as { id: string; ledger_id: string; field_id: string; status: string; total: number; filled: number }[],
});
const SALES = { id: "g1", name: "営業", color: "blue" };
const DEFS = [def("a", "案件", SALES, 6), def("b", "見込み", SALES, 0), def("c", "問い合わせ", null, 4)];
const AI = { name: "高本のAI", stopped: false };

describe("K-2018 口の答えを部品の値に直す", () => {
  it("K2018-UI-022 種類の字は口の field_types の label から作る（画面に種類の一覧を持たない）：画面の知らない種類 rating は「評価」・選び肢を持つ種類は「選択（紹介／広告）」・表に無い種類は鍵の字のまま。toSets はグループごとの組（会社の全部は group の無い組）で段階の色と終わりの印を持つ・pickLedger は在る id ならその台帳、無い id と無しなら頭の台帳・adviceOf は頼みが在れば埋めている文、無ければ足す前の文、ai が null・止まっている・0 件なら無し", () => {
    expect(typeText(field("手ごたえ", "rating"), TYPES)).toBe("評価");
    expect(typeText(field("出どころ", "select", ["紹介", "広告"]), TYPES)).toBe("選択（紹介／広告）");
    expect(typeText(field("謎", "mystery"), TYPES)).toBe("mystery");

    const sets = toSets(DEFS);
    expect(sets.map((s) => [s.group?.id ?? null, s.ledgers.map((l) => l.id)])).toEqual([
      ["g1", ["a", "b"]],
      [null, ["c"]],
    ]);
    expect(sets[0]!.group).toEqual(SALES);
    expect(sets[0]!.ledgers[0]).toMatchObject({ name: "案件", count: 6, stages: [{ name: "受注", color: "green", done: true }] });

    expect(pickLedger(DEFS, "c")?.id).toBe("c");
    expect(pickLedger(DEFS, "nowhere")?.id).toBe("a");
    expect(pickLedger(DEFS, null)?.id).toBe("a");
    expect(pickLedger([], "a")).toBeUndefined();

    const a = DEFS[0]!;
    expect(adviceOf(AI, a)).toEqual({
      ai: "高本のAI",
      text: "項目を足すなら、過去の 6 件は私が埋めておきます。合っているかは台帳で直せます。",
    });
    const filling = {
      ...a,
      fills: [{ id: "x", ledger_id: "a", field_id: "f-確度", status: "waiting", total: 6, filled: 2 }],
    };
    expect(adviceOf(AI, filling)?.text).toBe(
      "「確度」は、過去の 6 件を私が埋めています（2 件まで済み）。合っているかは台帳で直せます。",
    );
    expect(adviceOf(null, a)).toBeUndefined();
    expect(adviceOf({ ...AI, stopped: true }, a)).toBeUndefined();
    expect(adviceOf(AI, DEFS[1]!)).toBeUndefined();
  });
});
