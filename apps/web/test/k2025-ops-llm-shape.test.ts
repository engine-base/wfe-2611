// K-2025「運営：AI の動かし方と使用量」の単体の試験（画面の外の、決まった形だけ）：
//   口の答え（OpsLlm・OpsLlmLimit）→ 部品の値（features/V2/ops-llm/ops-llm-shape.ts）と、小窓の入力 → 送る体。
//   字は下絵（features/V2/ops-llm/sample.ts・views.tsx）が正。ブラウザ・口は使わない。
//   行 ID は 11_tickets/K-2025.md の表。テストはチケットを作る人が書き、実装する人は変えない
import { describe, expect, it } from "vitest";
import {
  changesOf,
  isLimitDetail,
  isOpsLlm,
  providerName,
  resetBody,
  routeText,
  saveBody,
  sinceOf,
  usageRows,
  viewOf,
} from "../features/V2/ops-llm/ops-llm-shape";
import { costRows, historyItems, stoppedNotices } from "../features/V2/ops-llm/limits";
import {
  ENGINE_BASE_ID,
  LIMIT_A,
  LIMIT_LATEST,
  LLM_A,
  LLM_CUSTOM,
  LLM_EMPTY,
  LLM_STOPPED_AT_LIMIT,
  LLM_NO_PRICE,
  LLM_STOPPED,
  REASON,
  SUMIRE_ID,
  SUMIRE_TOLD_BY,
  YAMADA_ID,
} from "../tests/k/ops-llm-mock";

describe("K-2025 口の答えの形を確かめる", () => {
  it("K2025-UT-001 形の見分け：正しい答えは通り、欄が欠けた・型が違う・並びでない答えは通らない（使う前に形を確かめる）", () => {
    expect(isOpsLlm(LLM_A)).toBe(true);
    expect(isOpsLlm(LLM_EMPTY)).toBe(true);
    expect(isOpsLlm(LLM_NO_PRICE)).toBe(true);
    for (const bad of [
      null,
      [],
      {},
      { ...LLM_A, companies: "x" },
      { ...LLM_A, can_edit: "true" },
      { ...LLM_A, companies: [{ ...LLM_A.companies[0], status: "open" }] },
      { ...LLM_A, companies: [{ ...LLM_A.companies[0], used_man: "62" }] },
      { ...LLM_A, companies: [{ ...LLM_A.companies[0], reached: "no" }] },
      { ...LLM_A, companies: [{ ...LLM_A.companies[0], warn_percent: "80" }] },
      { ...LLM_A, companies: [{ ...LLM_A.companies[0], told_by: 1 }] },
      { ...LLM_A, providers: [{ provider: "anthropic" }] },
      { ...LLM_A, plan_limits: [{ plan_key: "team", name: "チーム", limit_man: null }] },
    ])
      expect(isOpsLlm(bad), JSON.stringify(bad)).toBe(false);
    expect(isLimitDetail(LIMIT_A)).toBe(true);
    for (const bad of [
      null,
      {},
      { ...LIMIT_A, history: null },
      { ...LIMIT_A, limit_man: "150" },
      { ...LIMIT_A, custom: 1 },
    ])
      expect(isLimitDetail(bad), JSON.stringify(bad)).toBe(false);
  });
});

describe("K-2025 口の答え → 表の行", () => {
  it("K2025-UT-002 動かし方の字：bridge は「本人の PC」・byok は「自分のキー（提供者の名前）」・managed は許可済みなら「運営のキー」、許可の前は いつもの側「本人の PC」・閉じている側「待つ」・無い値と wait も同じ・知らない値は「—」", () => {
    expect(routeText("bridge", null, false, "default")).toBe("本人の PC");
    expect(routeText("byok", "anthropic", false, "default")).toBe("自分のキー（Anthropic）");
    expect(routeText("byok", "openai", false, "closed")).toBe("自分のキー（OpenAI）");
    expect(routeText("byok", "google", true, "closed")).toBe("自分のキー（Google）");
    expect(routeText("byok", null, false, "closed")).toBe("自分のキー");
    expect(routeText("managed", null, true, "default")).toBe("運営のキー");
    expect(routeText("managed", null, true, "closed")).toBe("運営のキー");
    expect(routeText("managed", null, false, "default")).toBe("本人の PC");
    expect(routeText("managed", null, false, "closed")).toBe("待つ");
    expect(routeText(null, null, false, "default")).toBe("本人の PC");
    expect(routeText(null, null, false, "closed")).toBe("待つ");
    expect(routeText("wait", null, false, "closed")).toBe("待つ");
    expect(routeText("local", null, false, "default")).toBe("—");
  });

  it("K2025-UT-003 日付の字：許可した日 2026-12-01 → 12/1", () => {
    expect(sinceOf("2026-12-01")).toBe("12/1");
    expect(sinceOf("2026-11-04")).toBe("11/4");
  });

  it("K2025-UT-004 既定：許可の表 4 行（棒の字・許可した日・運営のキーを使わない会社は棒なし）・費用の表は運営のキーを使う 2 社だけ・知らせなし・プランの上限 3 つ", () => {
    const v = viewOf(LLM_A);
    expect(
      v.permits.map((r) => [r.id, r.plan, r.route, r.routeClosed, r.status, r.since, r.usage?.text ?? null]),
    ).toEqual([
      [ENGINE_BASE_ID, "チーム", "本人の PC", "運営のキー", "allowed", "12/1", "62 / 100 万"],
      [SUMIRE_ID, "チーム", "本人の PC", "運営のキー", "allowed", "11/4", "88 / 100 万"],
      [
        LLM_A.companies[2]!.tenant_id,
        "ビジネス",
        "自分のキー（Anthropic）",
        "自分のキー（Anthropic）",
        "unneeded",
        undefined,
        null,
      ],
      [YAMADA_ID, "無料", "本人の PC", "待つ", "requested", undefined, null],
    ]);
    expect(v.costs.map((r) => [r.id, r.usage.text, r.stopped])).toEqual([
      [ENGINE_BASE_ID, "62 万 / 100 万", false],
      [SUMIRE_ID, "88 万 / 100 万", false],
    ]);
    expect(v.stopped).toEqual([]);
    expect(v.planLimits).toEqual([
      { key: "free", name: "無料", limit: 20 },
      { key: "team", name: "チーム", limit: 100 },
      { key: "business", name: "ビジネス", limit: 300 },
    ]);
    expect(v.usage).toEqual(usageRows(LLM_A.providers));
  });

  it("K2025-UT-005 止まっている会社：上限に届いた会社だけ stopped・知らせ 1 つ。届いていない（reached false）会社は上限内・知らせなし。請求と超過の値は持たない（K-2051）", () => {
    const v = viewOf(LLM_STOPPED_AT_LIMIT);
    expect(v.costs.map((r) => [r.id, r.stopped])).toEqual([
      [ENGINE_BASE_ID, false],
      [SUMIRE_ID, true],
    ]);
    expect(Object.keys(v.costs[1]!).sort()).toEqual(["company", "id", "stopped", "usage"]);
    expect(v.stopped.map((m) => [m.companyId, m.company])).toEqual([[SUMIRE_ID, "スミレ食品"]]);
    const edge = viewOf({ ...LLM_A, companies: [{ ...LLM_A.companies[1]!, used_man: 99 }] });
    expect([edge.costs[0]?.stopped, edge.stopped]).toEqual([false, []]);
  });

  it("K2051-UT-001 上限を個別に変えると、止まっているかがその場で替わる（下絵の計算）：ちょうどで止まる・上げると上限内に戻り知らせも消える・下げると止まる", () => {
    const c = {
      id: "a",
      company: "会社",
      planKey: "team",
      route: "",
      routeClosed: "",
      status: "allowed" as const,
      used: 100,
      toldBy: null,
    };
    const plans = [{ key: "team", name: "チーム", limit: 100 }];
    const at = (used: number, o: Record<string, number>) => [
      costRows([{ ...c, used }], plans, o)[0]?.stopped,
      stoppedNotices([{ ...c, used }], plans, o).length,
    ];
    expect([at(99, {}), at(100, {}), at(100, { a: 150 }), at(99, { a: 50 })]).toEqual([
      [false, 0],
      [true, 1],
      [false, 0],
      [true, 1],
    ]);
  });

  it("K2025-UT-006 個別：custom の会社だけ棒に個別の印・上限は個別の値。プランに上限が無い会社（limit_man null）は棒も費用の行も出さない", () => {
    const v = viewOf(LLM_CUSTOM);
    expect([v.permits[0]?.usage?.custom, v.permits[0]?.usage?.text, v.permits[1]?.usage?.custom]).toEqual([
      true,
      "62 / 150 万",
      false,
    ]);
    expect(v.costs[0]?.usage).toMatchObject({ used: 62, limit: 150, custom: true });
    const none = viewOf({
      ...LLM_A,
      companies: [{ ...LLM_A.companies[0]!, plan_limit_man: null, limit_man: null }],
    });
    expect([none.permits[0]?.usage, none.costs]).toEqual([null, []]);
  });

  it("K2025-UT-007 提供者の表：名前（Anthropic・OpenAI・Google）・会社数・万・費用は「33,600 円」、費用が無ければ「—」・知らない鍵は鍵のまま。空は空", () => {
    expect(usageRows(LLM_A.providers)).toEqual([
      { provider: "Anthropic", companies: 2, tokens: "112", cost: "33,600 円" },
      { provider: "OpenAI", companies: 1, tokens: "28", cost: "7,000 円" },
      { provider: "Google", companies: 1, tokens: "10", cost: "2,000 円" },
    ]);
    expect(usageRows(LLM_NO_PRICE.providers).map((r) => r.cost)).toEqual(["—", "—", "—"]);
    expect([
      providerName("anthropic"),
      providerName("openai"),
      providerName("google"),
      providerName("mistral"),
    ]).toEqual(["Anthropic", "OpenAI", "Google", "mistral"]);
    expect(usageRows([{ provider: "mistral", companies: 1, used_man: 3, cost_yen: null }])).toEqual([
      { provider: "mistral", companies: 1, tokens: "3", cost: "—" },
    ]);
    expect(usageRows([])).toEqual([]);
  });
});

describe("K-2025 1 社の上限の答え → 小窓", () => {
  it("K2025-UT-008 履歴：時刻は日本時間の「12/26 14:30」・誰が・変えた／戻したの字・理由。新しい順のまま", () => {
    const items = historyItems(changesOf(LIMIT_LATEST), ENGINE_BASE_ID);
    expect(items).toEqual([
      {
        at: "12/27 14:58",
        who: "佐野 美穂",
        text: "が AI の使用量の上限を変えた（150 万 → 180 万）",
        detail: "理由：先に変えた",
      },
      {
        at: "12/26 14:30",
        who: "高本 聖斗",
        text: "が AI の使用量の上限を変えた（100 万 → 150 万）",
        detail: "理由：問い合わせ「月末の請求書の取り込みで、今月だけ上限に届きそう」",
      },
    ]);
    const reset = changesOf({
      ...LIMIT_A,
      history: [{ ...LIMIT_A.history[0]!, from_man: 150, to_man: 100, reset: true }],
    });
    expect(historyItems(reset, ENGINE_BASE_ID)[0]?.text).toBe(
      "が AI の使用量の上限をプランの値に戻した（150 万 → 100 万）",
    );
    expect(changesOf({ ...LIMIT_A, history: [] })).toEqual([]);
  });

  it("K2025-UT-009 送る体（決める）：数でない・範囲の外は invalid・今と同じ数は same（送らない）・プランの値と同じ数は limit_man null・全角とカンマは数にする・理由は打ったまま", () => {
    for (const bad of ["0", "abc", "100000", "", "1.5", "-5", " "])
      expect(saveBody(bad, 150, 100, REASON)).toEqual({ kind: "invalid" });
    expect(saveBody("150", 150, 100, REASON)).toEqual({ kind: "same" });
    expect(saveBody("200", 150, 100, `  ${REASON}  `)).toEqual({
      kind: "send",
      body: { limit_man: 200, expected_limit_man: 150, reason: `  ${REASON}  ` },
    });
    expect(saveBody("２００", 150, 100, REASON)).toMatchObject({ kind: "send", body: { limit_man: 200 } });
    expect(saveBody("1,200", 150, 100, REASON)).toMatchObject({ kind: "send", body: { limit_man: 1200 } });
    expect(saveBody("99999", 150, 100, REASON)).toMatchObject({ kind: "send", body: { limit_man: 99999 } });
    expect(saveBody("1", 150, 100, REASON)).toMatchObject({ kind: "send", body: { limit_man: 1 } });
    expect(saveBody("100", 150, 100, REASON)).toEqual({
      kind: "send",
      body: { limit_man: null, expected_limit_man: 150, reason: REASON },
    });
    expect(saveBody("100", 100, 100, REASON)).toEqual({ kind: "same" });
  });

  it("K2025-UT-010 送る体（プランの値に戻す）：個別の会社は limit_man null と今の値（今の値がプランの値と同じでも送る）。個別でない会社は same（送らない）", () => {
    expect(resetBody(150, true, REASON)).toEqual({
      kind: "send",
      body: { limit_man: null, expected_limit_man: 150, reason: REASON },
    });
    expect(resetBody(100, true, REASON)).toEqual({
      kind: "send",
      body: { limit_man: null, expected_limit_man: 100, reason: REASON },
    });
    expect(resetBody(100, false, REASON)).toEqual({ kind: "same" });
  });
});

describe("K-2025 届いた境・先に伝えた人・知らせる %・止めた後", () => {
  it("K2025-UT-011 届いた境：reached true で使用＝上限の会社は知らせ 1 つ・費用の表も止まっている。先に伝えた人は「名前のAI」・居なければ null。知らせる % は棒にそのまま渡る（null は null）", () => {
    const edge = viewOf({ ...LLM_A, companies: [{ ...LLM_A.companies[1]!, used_man: 100, reached: true }] });
    expect(edge.stopped).toEqual([{ companyId: SUMIRE_ID, company: "スミレ食品", toldBy: null }]);
    expect(edge.costs[0]?.stopped).toBe(true);
    expect(viewOf(LLM_STOPPED_AT_LIMIT).stopped).toEqual([
      { companyId: SUMIRE_ID, company: "スミレ食品", toldBy: `${SUMIRE_TOLD_BY}のAI` },
    ]);
    expect(viewOf(LLM_NO_PRICE).stopped[0]?.toldBy).toBeNull();
    const v = viewOf(LLM_A);
    expect([v.permits[0]?.usage?.warnPercent, v.costs[0]?.usage.warnPercent]).toEqual([80, 80]);
    const none = viewOf({ ...LLM_A, companies: [{ ...LLM_A.companies[0]!, warn_percent: null }] });
    expect([none.permits[0]?.usage?.warnPercent, none.costs[0]?.usage.warnPercent]).toEqual([null, null]);
  });

  it("K2025-UT-012 止めた後：申請ありに戻った会社でも、今月の使用が在れば許可の表に棒・費用の表に 1 行が残る", () => {
    const v = viewOf(LLM_STOPPED);
    expect([v.permits[0]?.id, v.permits[0]?.status, v.permits[0]?.routeClosed, v.permits[0]?.usage?.text]).toEqual([
      ENGINE_BASE_ID,
      "requested",
      "待つ",
      "62 / 150 万",
    ]);
    expect(v.costs.map((r) => r.id)).toEqual([ENGINE_BASE_ID, SUMIRE_ID]);
  });
});
