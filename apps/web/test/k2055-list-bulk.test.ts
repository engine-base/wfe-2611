// K-2055「一覧のまとめて変える・条件のまとまり」の単体の試験（純粋な関数だけ・ブラウザ不要）。
//   まとまりの字 ⇔ 値（cond-groups.ts）・帯の欄（band-params.ts）・詳しくの行（filter-params.ts）・札の字（summary.ts）・保存した中身（open-view.ts）・送り方（bulk-send.ts）。
//   行 ID（K2055-UN-…）は 11_tickets/K-2055.md の表に 1 対 1 で結ぶ
import { describe, expect, it } from "vitest";
import { BAND_KEYS, carryBand, cleanBand } from "../features/F4/ticket-list/band-params";
import {
  allDone,
  byState,
  sendBulk,
  type BulkBody,
  type BulkReply,
  type BulkTarget,
} from "../features/F4/ticket-list/bulk-send";
import {
  GROUP_MAX,
  GROUP_ROW_MAX,
  cleanGroups,
  formatGroups,
  parseGroups,
} from "../features/F4/ticket-list/cond-groups";
import { COND_KEYS, FILTER_KEYS, paramsOf, rowsOfGroups, type CondRow } from "../features/F7/saved/filter-params";
import { hrefOf, readFilters } from "../features/F7/saved/open-view";
import { conditionsOf, groupConditionsOf, summaryOf } from "../features/F7/saved/summary";

const WHO = "11111111-0000-4000-8000-000000000001";
const KIND = "44444444-0000-4000-8000-000000000001";
const STAGE = "55555555-0000-4000-8000-000000000001";
const FIELD = "c0000000-0000-4000-8000-000000000001";
const OPTION = "c1000000-0000-4000-8000-000000000001";
const FULL = `any,assignee_id:${WHO},due_on:2026-11-02_2026-11-08;all,kind_id:${KIND},stage_id:${STAGE},done:false,cf:${FIELD}:${OPTION}`;
const NOW = new Date("2026-11-02T10:00:00+09:00");
const NAMES = {
  people: [{ id: WHO, name: "鈴木" }],
  kinds: [{ id: KIND, name: "提案" }],
  stages: [{ id: STAGE, name: "作業中" }],
  customFields: [
    { id: FIELD, name: "作業の区分", type: "select" as const, options: [{ id: OPTION, name: "スキルの更新" }] },
  ],
};
const row = (o: Partial<CondRow>): CondRow => ({ id: 1, field: "", op: "", value: "", from: "", to: "", ...o });

describe("条件のまとまりの字と値", () => {
  it("K2055-UN-001 URL の字を読んで同じ字に戻る（6 つの欄の全部）。大文字の id は小文字に。無い・空は空の並び", () => {
    expect(formatGroups(parseGroups(FULL))).toBe(FULL);
    expect(parseGroups(FULL).map((g) => [g.join, g.terms.length])).toEqual([
      ["any", 2],
      ["all", 4],
    ]);
    expect(cleanGroups(`any,assignee_id:${WHO.toUpperCase()}`)).toBe(`any,assignee_id:${WHO}`);
    expect(parseGroups(undefined)).toEqual([]);
    expect(formatGroups([])).toBeNull();
  });

  it("K2055-UN-002 形の外が 1 つでもあれば欄ごと外す：頭の言葉・知らない欄・uuid でない・行なし・行 9 つ・まとまり 5 つ・暦に無い日・始めが後・選択肢 2 つ", () => {
    const one = `any,assignee_id:${WHO}`;
    const bad = [
      `or,assignee_id:${WHO}`,
      `any,title:${WHO}`,
      "any,assignee_id:x",
      "any",
      ["any", ...Array.from({ length: GROUP_ROW_MAX + 1 }, () => "done:true")].join(","),
      Array.from({ length: GROUP_MAX + 1 }, () => one).join(";"),
      "any,due_on:2026-02-30_2026-03-01",
      "any,due_on:2026-03-02_2026-03-01",
      `any,cf:${FIELD}:${OPTION}:${OPTION}`,
      `${one};`,
    ];
    for (const raw of bad) expect(cleanGroups(raw), raw).toBeNull();
    expect(cleanBand({ groups: bad[0]!, done: "false" })).toEqual({ done: "false" });
  });

  it("K2055-UN-003 帯・一覧・詳しくの欄に groups が 1 つずつ在り、見え方を替えても運ぶ", () => {
    for (const keys of [BAND_KEYS, FILTER_KEYS, COND_KEYS] as readonly (readonly string[])[])
      expect(keys.filter((k) => k === "groups")).toHaveLength(1);
    const to = carryBand(new URLSearchParams("view=gantt"), new URLSearchParams({ view: "all", groups: FULL }));
    expect(Object.fromEntries(to)).toEqual({ view: "gantt", groups: FULL });
  });

  it("K2055-UN-004 詳しくの行とまとまり → 欄。まとまりの行は組む形に戻しても同じ字になる。まとまりが無ければ前と同じ欄だけ", () => {
    const top = [row({ field: "assignee", op: "が", value: WHO })];
    const any = [
      row({ field: "stage", op: "でない", value: "done" }),
      row({ field: "due", op: "は", value: "week" }),
      row({ field: `cf:${FIELD}`, op: "が", value: OPTION }),
    ];
    expect(paramsOf(top, "2026-11-02", [{ join: "any", rows: any }])).toEqual({
      assignee_id: WHO,
      groups: `any,done:false,due_on:2026-11-02_2026-11-08,cf:${FIELD}:${OPTION}`,
    });
    expect(paramsOf(top, "2026-11-02")).toEqual({ assignee_id: WHO });
    let id = 0;
    const back = rowsOfGroups(parseGroups(`${FULL};any,done:true`), () => ++id);
    expect(paramsOf([], "2026-11-02", back)).toEqual({ groups: `${FULL};any,done:true` });
    expect(new Set(back.flatMap((g) => g.rows.map((r) => r.id))).size).toBe(7);
  });

  it("K2055-UN-005 札の字：どれか 1 つは「または」・全部は「かつ」でつなぐ。1 つずつ外せ、最後の 1 つを外すと欄が消える。保存の小窓の要約にも出る", () => {
    const input = { extra: { done: "false", groups: FULL }, ...NAMES };
    const groups = groupConditionsOf(input, NOW);
    expect(groups.map((c) => c.text)).toEqual([
      "担当者：鈴木 または 期限：今週",
      "種別：提案 かつ 状態：作業中 かつ 状態：完了でない かつ 作業の区分：スキルの更新",
    ]);
    expect(conditionsOf(input, NOW).map((c) => c.id)).toEqual(["stage", "group:0", "group:1"]);
    const one = groups[0]!.drop(input.extra);
    expect(one).toEqual({ done: "false", groups: FULL.split(";")[1] });
    expect(groupConditionsOf({ ...input, extra: one }, NOW)[0]!.drop(one)).toEqual({ done: "false" });
    expect(summaryOf({ ...input, q: "", columns: [], density: "normal" }, NOW)).toContain(groups[0]!.text);
  });

  it("K2055-UN-006 保存した検索条件：groups つきを開ける。groups の無い前の中身も前のまま開ける", () => {
    const saved = { filters: { v: 1, view: "all", params: { groups: FULL } }, scope_id: null };
    expect(new URL(hrefOf(saved), "http://x").searchParams.get("groups")).toBe(FULL);
    const old = { v: 1, view: "all", params: { kind_id: KIND, done: "false" } };
    expect(readFilters(old)).toEqual(old);
  });
});

const targets = (n: number): BulkTarget[] =>
  Array.from({ length: n }, (_, i) => ({ id: `id-${i}`, number: `EG-${i}`, title: `題 ${i}` }));
const refuse = (status: number, code: string): BulkReply => ({
  ok: false,
  status,
  kind: status === 429 ? "rate_limited" : "failed",
  code,
  message: null,
  fields: {},
  retryAfterSec: null,
  body: {},
});
const CHANGE = { due_on: "2099-12-01", reason: "先方の都合" };

describe("まとめて変えるの送り方", () => {
  it("K2055-UN-007 20 件ずつ順に送り、結果をまとめる。答えに無い id は「変えられなかった」に入れる（黙って落とさない）", async () => {
    const bodies: BulkBody[] = [];
    const send = async (b: BulkBody): Promise<BulkReply> => {
      bodies.push(b);
      const [first, second, ...rest] = b.ticket_ids;
      return {
        ok: true,
        data: {
          updated: [
            { id: first, state: "same" },
            ...rest.filter((id) => id !== "id-24").map((id) => ({ id, state: "changed" })),
          ],
          skipped: [{ id: second, message: "完了しています" }],
        },
      };
    };
    const a = await sendBulk(targets(25), CHANGE, send, (c) => `文 ${c}`);
    expect(bodies.map((b) => b.ticket_ids.length)).toEqual([20, 5]);
    expect(bodies[0]).toMatchObject(CHANGE);
    if (!a.ok) throw new Error("通るはず");
    expect(byState(a.result, "same").map((r) => r.id)).toEqual(["id-0", "id-20"]);
    expect(byState(a.result, "changed")).toHaveLength(20);
    expect(a.result.skipped.map((s) => [s.number, s.message])).toEqual([
      ["EG-1", "完了しています"],
      ["EG-21", "完了しています"],
      ["EG-24", "文 E-PAGE-007"],
    ]);
    expect(allDone(a.result)).toBe(false);
  });

  it("K2055-UN-008 最初の回が断られたら断りを返す。後の回が断られたら、変わった物は残し、その回から後ろを「変えられなかった」に入れて止まる", async () => {
    const first = await sendBulk(
      targets(2),
      CHANGE,
      async () => refuse(503, "E-PAGE-003"),
      (c) => c,
    );
    expect(first).toMatchObject({ ok: false, refused: { code: "E-PAGE-003" } });
    expect(
      await sendBulk(
        targets(1),
        CHANGE,
        async () => null,
        (c) => c,
      ),
    ).toEqual({ ok: false, refused: null });
    let n = 0;
    const later = await sendBulk(
      targets(45),
      CHANGE,
      async (b) => {
        n += 1;
        return n === 1
          ? { ok: true, data: { updated: b.ticket_ids.map((id) => ({ id, state: "changed" })), skipped: [] } }
          : null;
      },
      (c) => c,
    );
    if (!later.ok) throw new Error("一部は通るはず");
    expect(n).toBe(2);
    expect(later.result.updated).toHaveLength(20);
    expect(later.result.skipped).toHaveLength(25);
    expect(new Set(later.result.skipped.map((s) => s.message))).toEqual(new Set(["E-PAGE-008"]));
  });
});
