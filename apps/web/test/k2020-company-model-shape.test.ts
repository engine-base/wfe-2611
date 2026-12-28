// K-2020「会社モデルを読む」の単体の試験（K2020-UT-001〜010・行 ID は 11_tickets/K-2020.md の表と 1 対 1）。
//   読むのは決まりの関数 apps/web/features/V2/company-model/model-shape.ts の modelViewOf・aiStoppedOf（React を描かない）。
//   口 getCompanyModel の答えを、下絵と同じ部品 CompanyModelView の値（CompanyModelViewProps）にする。日付は日本時間。
//   テストはチケットを切る人が書き、実装する人は変えない（D-128.125）
import { describe, expect, it } from "vitest";
import { aiStoppedOf, modelViewOf, type CompanyModelData } from "@/features/V2/company-model/model-shape";

const G1 = "0193c5a0-0000-7000-8000-00000000a001";
const L1 = "0193c5a0-0000-7000-8000-00000000b001";
const V = (n: number) => `0193c5a0-0000-7000-8000-00000000c00${n}`;
const TAKAMOTO = { id: "0193c5a0-0000-7000-8000-000000000a01", name: "高本 聖斗" };

const BASE: CompanyModelData = {
  workspace: { name: "ENGINE BASE" },
  version: { no: 3, changed_at: "2026-12-09T15:30:00.000Z" }, // 日本時間 12/10 0:30
  layers: [
    { id: "0193c5a0-0000-7000-8000-00000000d001", label: "会社", order_no: 1 },
    { id: "0193c5a0-0000-7000-8000-00000000d002", label: "グループ", order_no: 2 },
  ],
  parts: {
    goal: { count: 2, top_count: 1, top: [{ id: G1, name: "受注", target_value: "10", unit: "件" }] },
    ledger: { count: 1, rows: [{ id: L1, name: "案件", stages: 3, records: 2 }] },
    org: {
      members: 2,
      invited: 1,
      admins: ["高本 聖斗"],
      others: [
        { name: "佐藤 花子", invited: false },
        { name: "鈴木 一郎", invited: true },
      ],
      others_more: 0,
    },
    rule: {
      count: 2,
      company: 1,
      group: 0,
      personal: 1,
      top: [
        { id: "0193c5a0-0000-7000-8000-00000000e001", title: "外に出るものは承認を通す", place: "company" },
        { id: "0193c5a0-0000-7000-8000-00000000e002", title: "初回は値引きしない", place: "personal" },
      ],
    },
  },
  versions: [
    { id: V(3), no: 3, part: "ledger", name: "案件", part_version: 3, changed_at: "2026-12-09T15:30:00.000Z", changed_by: TAKAMOTO },
    { id: V(2), no: 2, part: "goal", name: "受注", part_version: 2, changed_at: "2026-12-08T01:00:00.000Z", changed_by: TAKAMOTO },
    { id: V(1), no: 1, part: "ledger", name: null, part_version: 1, changed_at: "2026-12-04T01:00:00.000Z", changed_by: null },
  ],
  templates: [],
};
const yes = () => true;
const view = (d: CompanyModelData = BASE, o: Partial<Parameters<typeof modelViewOf>[1]> = {}) =>
  modelViewOf(d, { aiName: "高本のAI", aiStopped: false, built: yes, ...o });
const part = (v: ReturnType<typeof view>, id: string) => v.parts.find((p) => p.id === id)!;
const pairs = (v: ReturnType<typeof view>, id: string) => {
  const viz = part(v, id).viz;
  return viz.kind === "pairs" ? viz.rows.map((r) => [r.k, r.v]) : [];
};

describe("K-2020 会社モデルの口の答えを画面の値にする", () => {
  it("K2020-UT-001 定義の箱：版の字は日本時間の日付・題は会社の名前・読むものは 3 つ", () => {
    const v = view();
    expect(v.core.version).toBe("会社モデル · 第 3 版 · 12/10");
    expect(v.core.title).toBe("ENGINE BASE の定義");
    expect(v.readers.map((r) => r.title)).toEqual(["画面", "1 人ずつのAI", "自動実行"]);
    expect(v.readers[2]!.note).toBe("いつ何を起動するかを、この定義から読む");
  });

  it("K2020-UT-002 中身の札は 目標・台帳の形・組織・決まり の順に 4 枚で、数と行と下の字が答えの値", () => {
    const v = view();
    expect(v.parts.map((p) => [p.id, p.title, p.count])).toEqual([
      ["goal", "目標", "2 件"],
      ["ledger", "台帳の形", "1 台帳"],
      ["org", "組織", "2 人"],
      ["rule", "決まり（ナレッジ）", "2 ページ"],
    ]);
    expect(pairs(v, "goal")).toEqual([["受注", "10件"]]);
    expect(part(v, "goal").foot).toBe("いちばん上の目標 1 件");
    expect(pairs(v, "ledger")).toEqual([["案件", "3 段階 · 2 件"]]);
    expect(part(v, "ledger").foot).toBe("段階・項目・集計は会社ごとに決める");
    expect(pairs(v, "org")).toEqual([
      ["管理者", "高本 聖斗"],
      ["メンバー", "佐藤 花子 · 鈴木 一郎（招待中）"],
    ]);
    expect(part(v, "org").foot).toBe("層：会社 › グループ（この会社の呼び方）");
    const rule = part(v, "rule").viz;
    expect(rule.kind).toBe("items");
    expect(rule.kind === "items" ? rule.rows.map((r) => [r.title, r.badge?.label, r.badge?.tone]) : []).toEqual([
      ["外に出るものは承認を通す", "会社", "warning"],
      ["初回は値引きしない", "自分", "neutral"],
    ]);
    expect(part(v, "rule").foot).toBe(
      "ナレッジに書く（会社 1 · グループ 0 · 自分 1）· 確実に止める物は運営のフック",
    );
    expect(v.templates).toEqual([]);
  });

  it("K2020-UT-003 いちばん新しい版の記録の札だけに「第 N 版で変更」・自分の AI の箱はその 1 行を言う", () => {
    const v = view();
    expect(part(v, "ledger").changed).toBe("第 3 版で変更");
    expect(part(v, "goal").changed).toBeUndefined();
    expect(part(v, "org").changed).toBeUndefined();
    expect(v.recent).toEqual({ aiName: "高本のAI", text: "第 3 版で変わったのは、台帳の形「案件」です。" });
    const noName = view({ ...BASE, versions: [{ ...BASE.versions[0]!, name: null }] });
    expect(noName.recent?.text).toBe("第 3 版で変わったのは、台帳の形です。");
  });

  it("K2020-UT-004 版の履歴の行：版・日本時間の日付・変わったところ・誰が（直した人が無ければ「—」）", () => {
    const v = view();
    expect(v.versions.map((r) => [r.id, r.version, r.at, r.what, r.by])).toEqual([
      [V(3), "第 3 版", "12/10", "台帳の形「案件」（第 3 版）", "高本 聖斗"],
      [V(2), "第 2 版", "12/8", "目標「受注」（第 2 版）", "高本 聖斗"],
      [V(1), "第 1 版", "12/4", "台帳の形（第 1 版）", "—"],
    ]);
  });

  it("K2020-UT-005 版が 0・目標も台帳の形も 0 なら空の画面。目標だけ在れば空でない", () => {
    const none: CompanyModelData = {
      ...BASE,
      version: { no: 0, changed_at: null },
      versions: [],
      parts: {
        ...BASE.parts,
        goal: { count: 0, top_count: 0, top: [] },
        ledger: { count: 0, rows: [] },
      },
    };
    const v = view(none);
    expect(v.core.version).toBe("会社モデル · 版はまだありません");
    expect(v.recent).toBeUndefined();
    expect(v.empty).toBe(true);
    expect(part(v, "goal").foot).toBe("目標はまだありません");
    const goalOnly = view({
      ...none,
      parts: { ...none.parts, goal: { count: 1, top_count: 1, top: [{ id: G1, name: "受注", target_value: "10", unit: "件" }] } },
    });
    expect(goalOnly.empty ?? false).toBe(false);
    expect(part(goalOnly, "goal").foot).toBe("いちばん上の目標 1 件");
  });

  it("K2020-UT-006 層が無い会社の形は「層 0・人 1・招待 0」の時だけ", () => {
    const soloOrg = { members: 1, invited: 0, admins: ["高本 聖斗"], others: [], others_more: 0 };
    const solo = view({ ...BASE, layers: [], parts: { ...BASE.parts, org: soloOrg } });
    expect(solo.solo?.top).toEqual({ id: "company", title: "会社（あなた）", note: "受注 10件" });
    expect(solo.solo?.nodes.map((n) => [n.id, n.title])).toEqual([
      ["me", "あなた"],
      ["ai", "高本のAI"],
    ]);
    expect(solo.solo?.nodes[0]!.note).toBe("高本 聖斗");
    expect(solo.solo?.note).toBe("人を招くと「層」が増え、目標は層ごとに配れるようになります。");
    expect(view({ ...BASE, parts: { ...BASE.parts, org: soloOrg } }).solo).toBeUndefined();
    expect(view({ ...BASE, layers: [], parts: { ...BASE.parts, org: { ...soloOrg, members: 2 } } }).solo).toBeUndefined();
    expect(view({ ...BASE, layers: [], parts: { ...BASE.parts, org: { ...soloOrg, invited: 1 } } }).solo).toBeUndefined();
    const noGoal = view({
      ...BASE,
      layers: [],
      parts: { ...BASE.parts, org: soloOrg, goal: { count: 0, top_count: 0, top: [] } },
    });
    expect(noGoal.solo?.top.note).toBe("目標はまだありません");
  });

  it("K2020-UT-007 行き先の画面がまだ無い間はリンクにしない（道が在れば、その道）", () => {
    const notYet = (route: string) => route === "/members" || route === "/knowledge";
    const before = view(BASE, { built: notYet });
    expect(part(before, "goal").href).toBeUndefined();
    expect(part(before, "ledger").href).toBeUndefined();
    expect(part(before, "org").href).toBe("/members");
    expect(part(before, "rule").href).toBe("/knowledge");
    expect(before.goalsHref).toBeUndefined();
    const soloOrg = { members: 1, invited: 0, admins: ["高本 聖斗"], others: [], others_more: 0 };
    const soloData = { ...BASE, layers: [], parts: { ...BASE.parts, org: soloOrg } };
    expect(view(soloData, { built: notYet }).solo?.editHref).toBeUndefined();
    const after = view();
    expect(part(after, "goal").href).toBe("/goals");
    expect(part(after, "ledger").href).toBe("/settings/ledgers");
    expect(after.goalsHref).toBe("/goals");
    expect(view(soloData).solo?.editHref).toBe(`/goals/${G1}/edit`);
  });

  it("K2020-UT-008 欠けた値：名前なし・目標値なし・単位なし・メンバーが居ない・ほか N 人・層なし", () => {
    const v = view({
      ...BASE,
      layers: [],
      parts: {
        ...BASE.parts,
        goal: {
          count: 3,
          top_count: 3,
          top: [
            { id: G1, name: null, target_value: null, unit: null },
            { id: V(8), name: "売上", target_value: "1200", unit: null },
            { id: V(9), name: "納期遵守", target_value: "95", unit: "%" },
          ],
        },
        ledger: { count: 1, rows: [{ id: L1, name: null, stages: 0, records: 0 }] },
        org: {
          members: 8,
          invited: 0,
          admins: ["高本 聖斗", "佐藤 花子"],
          others: [{ name: "鈴木 一郎", invited: false }],
          others_more: 2,
        },
      },
    });
    expect(pairs(v, "goal")).toEqual([
      ["（名前なし）", "—"],
      ["売上", "1,200"],
      ["納期遵守", "95%"],
    ]);
    expect(pairs(v, "ledger")).toEqual([["（名前なし）", "0 段階 · 0 件"]]);
    expect(pairs(v, "org")).toEqual([
      ["管理者", "高本 聖斗 · 佐藤 花子"],
      ["メンバー", "鈴木 一郎 ほか 2 人"],
    ]);
    expect(part(v, "org").foot).toBe("層はまだありません");
    const alone = view({
      ...BASE,
      parts: { ...BASE.parts, org: { members: 1, invited: 0, admins: ["高本 聖斗"], others: [], others_more: 0 } },
    });
    expect(pairs(alone, "org")).toEqual([["管理者", "高本 聖斗"]]);
  });

  it("K2020-UT-009 AI が止まっているか：稼働状況の runs が down の時だけ true（形が違っても投げない）", () => {
    const st = (state: string) => ({
      components: [
        { key: "web", label: "画面", state: "normal" },
        { key: "runs", label: "AI の実行", state },
      ],
      bands: [],
      maintenance_now: null,
    });
    expect(aiStoppedOf(st("down"))).toBe(true);
    expect(aiStoppedOf(st("degraded"))).toBe(false);
    expect(aiStoppedOf(st("normal"))).toBe(false);
    expect(aiStoppedOf({ components: [{ key: "web", label: "画面", state: "down" }] })).toBe(false);
    expect(aiStoppedOf({ bands: [] })).toBe(false);
    expect(aiStoppedOf(null)).toBe(false);
    expect(aiStoppedOf("down")).toBe(false);
  });

  it("K2020-UT-010 AI が止まっている間：自分の AI の箱は返さず、札と版の履歴は同じ", () => {
    const stopped = view(BASE, { aiStopped: true });
    const normal = view();
    expect(stopped.aiStopped).toBe(true);
    expect(stopped.recent).toBeUndefined();
    expect(stopped.parts).toEqual(normal.parts);
    expect(stopped.versions).toEqual(normal.versions);
    expect(normal.aiStopped ?? false).toBe(false);
  });
});
