// K-2020「会社モデルを読む」の単体の試験（K2020-UT-001〜016・行 ID は 11_tickets/K-2020.md の表と 1 対 1）。
//   読むのは決まりの関数 apps/web/features/V2/company-model/model-shape.ts の modelViewOf・aiStoppedOf（React を描かない）。
//   口 getCompanyModel の答えと、スキルの口（K-2021）・くり返すチケットの口（K-2022）の行を、
//   下絵と同じ部品 CompanyModelView の値（CompanyModelViewProps）にする。日付は口が返す日本時間の日（YYYY-MM-DD）。
//   テストはチケットを切る人が書き、実装する人は変えない（D-128.125）
import { describe, expect, it } from "vitest";
import {
  aiStoppedOf,
  modelViewOf,
  type CompanyModelData,
  type RepeatRow,
  type SkillRow,
} from "@/features/V2/company-model/model-shape";

const G1 = "0193c5a0-0000-7000-8000-00000000a001";
const L1 = "0193c5a0-0000-7000-8000-00000000b001";
const TAKAMOTO = { id: "0193c5a0-0000-7000-8000-000000000a01", name: "高本 聖斗" };
const SATO = { id: "0193c5a0-0000-7000-8000-000000000a02", name: "佐藤 花子" };

const BASE: CompanyModelData = {
  workspace: { name: "ENGINE BASE" },
  version: { no: 3, changed_on: "2026-12-10" },
  layers: [
    { id: "0193c5a0-0000-7000-8000-00000000d001", label: "会社", order_no: 1 },
    { id: "0193c5a0-0000-7000-8000-00000000d002", label: "グループ", order_no: 2 },
  ],
  parts: {
    goal: {
      count: 2,
      depth: 2,
      unallocated: 0,
      top: [{ id: G1, name: "受注", target_value: "10", unit: "件", progress_pct: null }],
    },
    ledger: {
      count: 1,
      rows: [
        {
          id: L1,
          name: "案件",
          stages: 3,
          records: 2,
          by_stage: [
            { label: "引合", count: 2 },
            { label: "提案", count: 0 },
            { label: "受注", count: 0 },
          ],
        },
      ],
    },
    org: {
      members: 2,
      invited: 1,
      admins: ["高本 聖斗"],
      others: [
        { name: "佐藤 花子", invited: false },
        { name: "鈴木 一郎", invited: true },
      ],
      others_more: 0,
      ais: ["高本 聖斗"],
      ais_more: 0,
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
    memory: { count: 6, company: 1, group: 1, personal: 2, ai: 1, pending: 1, recent: ["京蟻は税込を先に"] },
  },
  changed: { ledger: { no: 3, count: 1 }, goal: { no: 2, count: 1 } },
  versions: [
    { no: 3, date: "2026-12-10", changes: [{ part: "ledger", count: 1, names: ["案件"] }], by: [TAKAMOTO] },
    { no: 2, date: "2026-12-08", changes: [{ part: "goal", count: 1, names: ["受注"] }], by: [TAKAMOTO] },
    { no: 1, date: "2026-12-04", changes: [{ part: "ledger", count: 1, names: [] }], by: [] },
  ],
  templates: [],
};
const SKILLS: readonly SkillRow[] = [
  { name: "チケットを作る", out: "none" },
  { name: "メールを送る", out: "approval" },
];
const rep = (title: string, o: Partial<RepeatRow> = {}): RepeatRow => ({
  title,
  time: "06:00",
  paused: false,
  next_kind: "at",
  ...o,
});
const REPEATS: readonly RepeatRow[] = [rep("発注ナビの案件を探す"), rep("請求書を当日に出す", { time: "06:30" })];

const yes = () => true;
type Opts = Parameters<typeof modelViewOf>[1];
const view = (d: CompanyModelData = BASE, o: Partial<Opts> = {}) =>
  modelViewOf(d, {
    aiName: "高本のAI",
    aiStopped: false,
    built: yes,
    skills: { rows: SKILLS, count: SKILLS.length },
    repeats: REPEATS,
    ...o,
  });
type View = ReturnType<typeof view>;
const part = (v: View, id: string) => v.parts.find((p) => p.id === id)!;
const pairs = (v: View, id: string) => {
  const viz = part(v, id).viz;
  return viz.kind === "pairs" ? viz.rows.map((r) => [r.k, r.v]) : [];
};
const items = (v: View, id: string) => {
  const viz = part(v, id).viz;
  return viz.kind === "items" ? viz.rows : [];
};
const withParts = (p: Partial<CompanyModelData["parts"]>): CompanyModelData => ({
  ...BASE,
  parts: { ...BASE.parts, ...p },
});

describe("K-2020 会社モデルの口の答えを画面の値にする", () => {
  it("K2020-UT-001 真ん中の箱：会社の名前・版と日・読むもの 3 つ。自動実行はくり返すチケットの時刻から組む", () => {
    const v = view(BASE, { repeats: [rep("a", { time: "06:30" }), rep("b"), rep("c"), rep("止めた物", { time: "05:00", next_kind: "off" })] });
    expect(v.core.version).toBe("会社モデル · 第 3 版 · 12/10");
    expect(v.core.title).toBe("ENGINE BASE の定義");
    expect(v.core.note).toContain("1 つの定義として持っています");
    expect(v.readers.map((r) => r.id)).toEqual(["screen", "staff", "auto"]);
    expect(v.readers.map((r) => r.title)).toEqual(["画面", "1 人ずつのAI", "自動実行"]);
    expect(v.readers[2]!.note).toBe("06:00 ／ 06:30");
    const none = "くり返すチケットを決めると、決めた時刻に動く";
    expect(view(BASE, { repeats: [] }).readers[2]!.note).toBe(none);
    expect(view(BASE, { repeats: null }).readers[2]!.note).toBe(none);
    expect(view(BASE, { repeats: [rep("a", { time: "09:00" }), rep("b", { time: "07:00" }), rep("c", { time: "08:00" }), rep("d", { time: "10:00" })] }).readers[2]!.note).toBe(
      "07:00 ／ 08:00 ／ 09:00",
    );
  });

  it("K2020-UT-002 札は 7 枚（目標・台帳の形・くり返すチケット・スキル・組織・決まり・記憶）で、数と行と下の字が決まりどおり", () => {
    const v = view();
    expect(v.parts.map((p) => p.id)).toEqual(["goal", "ledger", "duty", "staff", "org", "rule", "memory"]);
    expect(v.parts.map((p) => p.icon)).toEqual(["goal", "ledger", "duty", "staff", "org", "rule", "memory"]);
    expect(v.parts.map((p) => p.title)).toEqual([
      "目標",
      "台帳の形",
      "くり返すチケット",
      "スキル",
      "組織",
      "決まり（ナレッジ）",
      "記憶とナレッジ",
    ]);
    expect(v.parts.map((p) => p.count)).toEqual(["2 層", "1 台帳", "2 件", "2 つ", "2 人", "2 ページ", "6 件"]);
    expect(pairs(v, "goal")).toEqual([["受注", "10件"]]);
    expect(part(v, "goal").foot).toBe("未配分 0");
    expect(pairs(v, "ledger")).toEqual([["案件", "3 段階 · 2 件（引合 2）"]]);
    expect(part(v, "ledger").foot).toBe("段階・項目・集計は会社ごとに決める");
    expect(pairs(v, "org")).toEqual([
      ["代表", "高本 聖斗"],
      ["メンバー", "佐藤 花子 · 鈴木 一郎（招待中）"],
      ["1 人ずつのAI", "高本のAI"],
    ]);
    expect(part(v, "org").foot).toBe("層：会社 › グループ（この会社の呼び方）");
    expect(items(v, "rule").map((r) => [r.title, r.badge?.label, r.badge?.tone])).toEqual([
      ["外に出るものは承認を通す", "会社", "warning"],
      ["初回は値引きしない", "自分", "neutral"],
    ]);
    expect(part(v, "rule").foot).toBe(
      "ナレッジに書く（会社 1 · グループ 0 · 自分 1）· 確実に止める物は運営のフック",
    );
  });

  it("K2020-UT-003 変わったところ：いちばん新しい版の変更を文にし、札の札は 1 つ前の版までに付ける", () => {
    const d: CompanyModelData = {
      ...BASE,
      version: { no: 4, changed_on: "2026-12-10" },
      changed: {
        duty: { no: 4, count: 1 },
        memory: { no: 4, count: 2 },
        goal: { no: 3, count: 1 },
        staff: { no: 2, count: 1 },
      },
      versions: [
        {
          no: 4,
          date: "2026-12-10",
          changes: [
            { part: "duty", count: 1, names: ["発注ナビの案件を探す"] },
            { part: "memory", count: 2, names: [] },
          ],
          by: [TAKAMOTO],
        },
        { no: 3, date: "2026-12-08", changes: [{ part: "goal", count: 1, names: ["今期の売上"] }], by: [TAKAMOTO] },
        { no: 2, date: "2026-12-05", changes: [{ part: "staff", count: 1, names: ["メールを送る"] }], by: [TAKAMOTO] },
      ],
    };
    const v = view(d);
    expect(v.recent).toEqual({
      aiName: "高本のAI",
      text: "第 4 版で変わったのは 2 か所です。くり返すチケット「発注ナビの案件を探す」、記憶 2 件。",
    });
    expect(part(v, "duty").changed).toBe("第 4 版で変更");
    expect(part(v, "memory").changed).toBe("第 4 版で ＋2");
    expect(part(v, "goal").changed).toBe("第 3 版で改訂");
    expect(part(v, "staff").changed).toBeUndefined();
    expect(part(v, "ledger").changed).toBeUndefined();
    expect(part(v, "duty").foot).toBe("発注ナビの案件を探す");
  });

  it("K2020-UT-004 版の履歴の行：版・日・変わったところ・誰が", () => {
    const d: CompanyModelData = {
      ...BASE,
      version: { no: 2, changed_on: "2026-12-08" },
      versions: [
        { no: 2, date: "2026-12-08", changes: [{ part: "goal", count: 2, names: ["受注"] }], by: [SATO, TAKAMOTO] },
        { no: 1, date: "2026-12-04", changes: [{ part: "ledger", count: 1, names: [] }], by: [] },
      ],
    };
    expect(view(d).versions).toEqual([
      { id: "v2", version: "第 2 版", at: "12/8", what: "目標「受注」 ほか 1 件", by: "佐藤 花子 · 高本 聖斗" },
      { id: "v1", version: "第 1 版", at: "12/4", what: "台帳の形 1 件", by: "—" },
    ]);
    const two: CompanyModelData = {
      ...d,
      versions: [
        {
          no: 1,
          date: "2026-01-05",
          changes: [
            { part: "rule", count: 1, names: ["外に出るものは承認を通す"] },
            { part: "org", count: 1, names: ["部"] },
          ],
          by: [TAKAMOTO],
        },
      ],
    };
    expect(view(two).versions[0]).toEqual({
      id: "v1",
      version: "第 1 版",
      at: "1/5",
      what: "決まり「外に出るものは承認を通す」 · 組織「部」",
      by: "高本 聖斗",
    });
  });

  it("K2020-UT-005 版が無い・定義が空：版はまだありません・変わったところは出さない・空の画面にする", () => {
    const none: CompanyModelData = {
      ...withParts({ goal: { count: 0, depth: 0, unallocated: 0, top: [] }, ledger: { count: 0, rows: [] } }),
      version: { no: 0, changed_on: null },
      changed: {},
      versions: [],
    };
    const v = view(none);
    expect(v.core.version).toBe("会社モデル · 版はまだありません");
    expect(v.recent).toBeUndefined();
    expect(v.empty).toBe(true);
    expect(v.versions).toEqual([]);
    expect(part(v, "goal").foot).toBe("目標はまだありません");
    expect(part(v, "goal").count).toBe("0 層");
    const goalOnly = view(withParts({ ledger: { count: 0, rows: [] } }));
    expect(goalOnly.empty ?? false).toBe(false);
    expect(part(goalOnly, "goal").foot).toBe("未配分 0");
    expect(view(withParts({ goal: { ...BASE.parts.goal, unallocated: 3 } })).parts[0]!.foot).toBe("未配分 3");
  });

  it("K2020-UT-006 層が無い会社：層 0・人 1・招待 0 の時だけ 3 段の形にする", () => {
    const org = (members: number, invited: number) => ({ ...BASE.parts.org, members, invited, others: [] });
    const solo = view({ ...withParts({ org: org(1, 0) }), layers: [] });
    expect(solo.solo?.top).toEqual({ id: "company", title: "会社（あなた）", note: "受注 10件" });
    expect(solo.solo?.nodes).toEqual([
      { id: "me", title: "あなた", note: "高本 聖斗" },
      { id: "ai", title: "高本のAI", note: "チケットを作る · メールを送る" },
    ]);
    expect(solo.solo?.note).toBe("人を招くと「層」が増え、目標は層ごとに配れるようになります。");
    expect(solo.solo?.editHref).toBe(`/goals/${G1}/edit`);
    expect(solo.core.version).toBe("会社モデル · 第 3 版 · 層が無い会社（会社 → あなた → 自分のAI の 3 段）");
    expect(view({ ...withParts({ org: org(1, 0) }), layers: [] }, { skills: null }).solo?.nodes[1]!.note).toBe("");
    const noGoal = view({
      ...withParts({ org: org(1, 0), goal: { count: 0, depth: 0, unallocated: 0, top: [] } }),
      layers: [],
    });
    expect(noGoal.solo?.top.note).toBe("目標はまだありません");
    expect(noGoal.solo?.editHref).toBeUndefined();
    expect(view(withParts({ org: org(1, 0) })).solo).toBeUndefined();
    expect(view({ ...withParts({ org: org(2, 0) }), layers: [] }).solo).toBeUndefined();
    expect(view({ ...withParts({ org: org(1, 1) }), layers: [] }).solo).toBeUndefined();
  });

  it("K2020-UT-007 行き先：まだ無い画面へはリンクにしない。今ある画面へは道を渡す", () => {
    const soloData = { ...withParts({ org: { ...BASE.parts.org, members: 1, invited: 0, others: [] } }), layers: [] };
    const missing = new Set(["/goals", "/goals/:id/edit", "/settings/ledgers", "/ai/skills"]);
    const built = (route: string) => !missing.has(route);
    const off = view(BASE, { built });
    expect(part(off, "goal").href).toBeUndefined();
    expect(part(off, "ledger").href).toBeUndefined();
    expect(part(off, "staff").href).toBeUndefined();
    expect(part(off, "duty").href).toBe("/tickets");
    expect(part(off, "org").href).toBe("/members");
    expect(part(off, "rule").href).toBe("/knowledge");
    expect(part(off, "memory").href).toBe("/ai/talk");
    expect(off.goalsHref).toBeUndefined();
    expect(view(soloData, { built }).solo?.editHref).toBeUndefined();
    const on = view();
    expect(part(on, "goal").href).toBe("/goals");
    expect(part(on, "ledger").href).toBe("/settings/ledgers");
    expect(part(on, "staff").href).toBe("/ai/skills");
    expect(on.goalsHref).toBe("/goals");
  });

  it("K2020-UT-008 欠けた値：名前なし・値なし・単位なし・人なし・層なし・行の無い台帳・知らない札", () => {
    const d: CompanyModelData = {
      ...withParts({
        goal: {
          count: 2,
          depth: 1,
          unallocated: 2,
          top: [
            { id: G1, name: null, target_value: null, unit: null, progress_pct: null },
            { id: L1, name: "売上", target_value: "1200", unit: null, progress_pct: null },
          ],
        },
        ledger: { count: 1, rows: [{ id: L1, name: null, stages: 4, records: 0, by_stage: [] }] },
        org: { members: 8, invited: 0, admins: ["高本 聖斗"], others: [], others_more: 2, ais: [], ais_more: 3 },
      }),
      layers: [],
      versions: [{ no: 3, date: "2026-12-10", changes: [{ part: "extra", count: 1, names: [] }], by: [] }],
    };
    const v = view(d);
    expect(pairs(v, "goal")).toEqual([
      ["（名前なし）", "—"],
      ["売上", "1,200"],
    ]);
    expect(pairs(v, "ledger")).toEqual([["（名前なし）", "4 段階"]]);
    expect(pairs(v, "org")).toEqual([["代表", "高本 聖斗"]]);
    expect(part(v, "org").foot).toBe("層はまだありません");
    expect(v.versions[0]!.what).toBe("extra 1 件");
    const more = view(
      withParts({
        org: {
          ...BASE.parts.org,
          others: [{ name: "佐藤 花子", invited: false }],
          others_more: 2,
          ais: ["高本　聖斗", "佐藤 花子"],
          ais_more: 3,
        },
      }),
    );
    expect(pairs(more, "org")).toEqual([
      ["代表", "高本 聖斗"],
      ["メンバー", "佐藤 花子 ほか 2 人"],
      ["1 人ずつのAI", "高本のAI · 佐藤のAI ほか 3"],
    ]);
  });

  it("K2020-UT-009 AI が止まっているか：稼働状況の runs が down の時だけ真（形が違っても投げない）", () => {
    const st = (state: string) => ({ components: [{ key: "web", state: "normal" }, { key: "runs", state }] });
    expect(aiStoppedOf(st("down"))).toBe(true);
    expect(aiStoppedOf(st("degraded"))).toBe(false);
    expect(aiStoppedOf(st("normal"))).toBe(false);
    expect(aiStoppedOf({ components: [{ key: "web", state: "down" }] })).toBe(false);
    expect(aiStoppedOf({})).toBe(false);
    expect(aiStoppedOf(null)).toBe(false);
    expect(aiStoppedOf("down")).toBe(false);
  });

  it("K2020-UT-010 AI が止まっている間：変わったところは返さず、札と版の履歴は同じ", () => {
    const stopped = view(BASE, { aiStopped: true });
    const running = view();
    expect(stopped.recent).toBeUndefined();
    expect(stopped.aiStopped).toBe(true);
    expect(running.recent?.text).toBe("第 3 版で変わったのは 1 か所です。台帳の形「案件」。");
    expect(stopped.parts).toEqual(running.parts);
    expect(stopped.versions).toEqual(running.versions);
  });

  it("K2020-UT-011 くり返すチケットの札：グループの名前が在ればグループごと、無ければ題の行", () => {
    const grouped: RepeatRow[] = [
      rep("発注ナビの案件を探す", { scope_name: "営業" }),
      rep("提案の一次返信", { scope_name: "営業" }),
      rep("失注の振り返り", { scope_name: "営業", paused: true }),
      rep("納品前の確かめ", { scope_name: "受託開発" }),
      rep("進みの報告", { scope_name: "受託開発" }),
      rep("やめた決まり", { scope_name: "経理", next_kind: "off" }),
    ];
    const g = view(BASE, { repeats: grouped });
    expect(part(g, "duty").count).toBe("5 件");
    expect(pairs(g, "duty")).toEqual([
      ["営業 3", "発注ナビの案件を探す · 提案の一次返信"],
      ["受託開発 2", "納品前の確かめ · 進みの報告"],
    ]);
    expect(part(g, "duty").foot).toBe("止めている 1 件");
    const mixed = view(BASE, { repeats: [...grouped.slice(0, 3), rep("グループの名前が無い行")] });
    expect(part(mixed, "duty").count).toBe("4 件");
    expect(pairs(mixed, "duty")).toEqual([
      ["発注ナビの案件を探す", "動いている"],
      ["提案の一次返信", "動いている"],
      ["失注の振り返り", "止めている"],
    ]);
    const changed: CompanyModelData = {
      ...BASE,
      changed: { ...BASE.changed, duty: { no: 3, count: 1 } },
      versions: [
        {
          no: 3,
          date: "2026-12-10",
          changes: [{ part: "duty", count: 1, names: ["発注ナビの案件を探す"] }],
          by: [TAKAMOTO],
        },
        ...BASE.versions.slice(1),
      ],
    };
    expect(part(view(changed, { repeats: grouped }), "duty").foot).toBe("発注ナビの案件を探す");
    expect(part(view(BASE, { repeats: [] }), "duty").count).toBe("0 件");
  });

  it("K2020-UT-012 スキルの札：外に出ない物は「出ない」・ほかは「承認が要る」。数は口の数", () => {
    const rows: SkillRow[] = [
      { name: "チケットを作る", out: "none" },
      { name: "メールを送る", out: "approval" },
      { name: "請求書を作る", out: "unknown" },
      { name: "4 つ目", out: "none" },
    ];
    const v = view(BASE, { skills: { rows, count: 8 } });
    expect(part(v, "staff").count).toBe("8 つ");
    expect(items(v, "staff")).toEqual([
      { title: "チケットを作る", note: "承認なしで実行できる", badge: { label: "出ない", tone: "success" } },
      { title: "メールを送る", note: "外に出る前に人が承認する", badge: { label: "承認が要る", tone: "warning" } },
      { title: "請求書を作る", note: "外に出る前に人が承認する", badge: { label: "承認が要る", tone: "warning" } },
    ]);
    expect(part(v, "staff").foot).toBe("運営が配る · 自分のAI で使う");
  });

  it("K2020-UT-013 記憶の札：会社・グループ・個人・自分のAI・確認待ちの順に数を出す", () => {
    const v = view(
      withParts({
        memory: {
          count: 14,
          company: 4,
          group: 3,
          personal: 3,
          ai: 2,
          pending: 2,
          recent: ["京蟻は税込を先に", "請求書は内訳の行を付ける"],
        },
      }),
    );
    expect(part(v, "memory").count).toBe("14 件");
    expect(pairs(v, "memory")).toEqual([
      ["会社", "4 件"],
      ["グループ", "3 件"],
      ["個人", "3 件"],
      ["自分のAI", "2 件"],
      ["確認待ち", "2 件"],
    ]);
    expect(part(v, "memory").foot).toBe("京蟻は税込を先に · 請求書は内訳の行を付ける");
    const zero = view(
      withParts({ memory: { count: 0, company: 0, group: 0, personal: 0, ai: 0, pending: 0, recent: [] } }),
    );
    expect(part(zero, "memory").count).toBe("0 件");
    expect(part(zero, "memory").foot).toBe("記憶はまだありません");
  });

  it("K2020-UT-014 テンプレの行：口の行の後ろに、いつも「自社のいまの定義」を 1 行", () => {
    const t = (id: string, o: Partial<CompanyModelData["templates"][number]>) => ({
      id,
      name: "ENGINE BASE の定義（第 2 版）",
      source: "company" as const,
      is_base: false,
      version_no: 2,
      saved_at: "2026-12-08T03:00:00.000Z",
      ...o,
    });
    const v = view({
      ...BASE,
      templates: [t("t-ops", { name: "受託開発（一人社長）", source: "ops", is_base: true, version_no: 1 }), t("t-own", {})],
    });
    expect(v.templates).toEqual([
      { id: "t-ops", name: "受託開発（一人社長）", source: "運営が配った", body: "第 1 版の写し", act: "base" },
      { id: "t-own", name: "ENGINE BASE の定義（第 2 版）", source: "会社で作った", body: "第 2 版の写し", act: "saved" },
      { id: "current", name: "自社のいまの定義", source: "会社で作った", body: "第 3 版の写し", act: "save" },
    ]);
    expect(v.templateNote).toContain("テンプレは勝手には共有されません");
    const zero = view({ ...BASE, version: { no: 0, changed_on: null }, versions: [], changed: {}, templates: [] });
    expect(zero.templates).toEqual([
      { id: "current", name: "自社のいまの定義", source: "会社で作った", body: "いまの定義の写し", act: "save" },
    ]);
  });

  it("K2020-UT-015 目標の札：進みの値が全部在る時だけ棒、ほかは名前と目標値", () => {
    const top = (name: string, target: string, unit: string, pct: number | null) => ({
      id: `${G1.slice(0, -1)}${name.length}`,
      name,
      target_value: target,
      unit,
      progress_pct: pct,
    });
    const goal = (rows: ReturnType<typeof top>[]) => withParts({ goal: { ...BASE.parts.goal, top: rows } });
    const all = part(view(goal([top("受注", "10", "件", 40), top("売上高", "1200", "万円", 69)])), "goal").viz;
    expect(all).toEqual({
      kind: "meters",
      rows: [
        { label: "受注 10件", value: 40, max: 100, text: "40%" },
        { label: "売上高 1,200万円", value: 69, max: 100, text: "69%" },
      ],
    });
    expect(part(view(goal([top("受注", "10", "件", null)])), "goal").viz.kind).toBe("pairs");
    expect(part(view(goal([top("受注", "10", "件", 40), top("売上高", "1200", "万円", null)])), "goal").viz.kind).toBe(
      "pairs",
    );
  });

  it("K2020-UT-016 脇の口が読めない：その札だけ「読めませんでした」。受け取った値は入れ替えない", () => {
    const frozen = JSON.stringify(BASE);
    const both = view();
    const noSkills = view(BASE, { skills: null });
    const noRepeats = view(BASE, { repeats: null });
    const UNREADABLE = "読めませんでした。開き直してください";
    expect([part(noSkills, "staff").count, part(noSkills, "staff").foot]).toEqual(["—", UNREADABLE]);
    expect(items(noSkills, "staff")).toEqual([]);
    expect(part(noSkills, "staff").viz.kind).toBe("items");
    expect([part(noRepeats, "duty").count, part(noRepeats, "duty").foot]).toEqual(["—", UNREADABLE]);
    expect(pairs(noRepeats, "duty")).toEqual([]);
    expect(part(noRepeats, "duty").viz.kind).toBe("pairs");
    const rest = (v: View, skip: string) => v.parts.filter((p) => p.id !== skip);
    expect(rest(noSkills, "staff")).toEqual(rest(both, "staff"));
    expect(rest(noRepeats, "duty").filter((p) => p.id !== "duty")).toEqual(rest(both, "duty"));
    expect(noSkills.versions).toEqual(both.versions);
    expect(noRepeats.versions).toEqual(both.versions);
    expect(JSON.stringify(BASE)).toBe(frozen);
    expect(SKILLS.length).toBe(2);
    expect(REPEATS.length).toBe(2);
  });
});
