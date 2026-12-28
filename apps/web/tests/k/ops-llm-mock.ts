// 運営：AI の動かし方と使用量（/ops/llm・K-2025）の試験の道具と答えの見本（ブラウザの試験と画面の外の試験の両方が読む）。
//   ops-mock.ts（K-965：運営のログインと外枠）の後ろに、この画面の口 4 本と本人確認の取り直しの口の差し替えを足す（後に足した route が先に効く）。
//   答えの形は 11_tickets/K-2025.md の「前提と制約」の口（OpsLlm・OpsLlmLimit・OpsLlmPermit）。
//   字・数は下絵（apps/web/features/V2/ops-llm/sample.ts）と同じになる値。今は 2026-12-27 15:05（日本時間）に止める。固定の待ちは使わない
import type { Page, Request, Route } from "@playwright/test";

export const LLM_NOW = new Date("2026-12-27T06:05:00Z");
export const LLM_PATH = "/ops/llm";

export const ENGINE_BASE_ID = "0193c5a0-0000-7000-8000-000000020251";
export const SUMIRE_ID = "0193c5a0-0000-7000-8000-000000020252";
export const MINATO_ID = "0193c5a0-0000-7000-8000-000000020253";
export const YAMADA_ID = "0193c5a0-0000-7000-8000-000000020254";
export const ME_NAME = "高本 聖斗";
export const SANO_NAME = "佐野 美穂";
/** スミレ食品で今月「従量で続ける」を押した人（知らせの「会社側では◯◯のAIが先に伝えています」の◯◯） */
export const SUMIRE_TOLD_BY = "佐藤 花";
export const REASON = "問い合わせ「決算の資料の取り込みで、来月まで使用量が増える」";

export const PLAN_LIMITS_A = [
  { plan_key: "free", name: "無料", limit_man: 20 },
  { plan_key: "team", name: "チーム", limit_man: 100 },
  { plan_key: "business", name: "ビジネス", limit_man: 300 },
];

interface CompanyA {
  tenant_id: string;
  name: string;
  plan_key: string;
  plan_name: string;
  route: string | null;
  route_closed: string | null;
  provider: string | null;
  status: "allowed" | "requested" | "unneeded";
  allowed_on: string | null;
  used_man: number | null;
  /** 今月のトークンが上限（万 × 10000）以上か */
  reached: boolean;
  plan_limit_man: number | null;
  limit_man: number | null;
  custom: boolean;
  /** そのプランの、超過 1 万あたりの従量の値段（円）。決まっていなければ null */
  metered_yen_per_man: number | null;
  /** そのプランの知らせる %（決まっていなければ null） */
  warn_percent: number | null;
  /** 今月「従量で続ける」を押した会社の人の名前（無ければ null） */
  told_by: string | null;
}
const ENGINE_BASE: CompanyA = {
  tenant_id: ENGINE_BASE_ID,
  name: "株式会社ENGINE BASE",
  plan_key: "team",
  plan_name: "チーム",
  route: "bridge",
  route_closed: "managed",
  provider: null,
  status: "allowed",
  allowed_on: "2026-12-01",
  used_man: 62,
  reached: false,
  plan_limit_man: 100,
  limit_man: 100,
  custom: false,
  metered_yen_per_man: 300,
  warn_percent: 80,
  told_by: null,
};
const SUMIRE: CompanyA = {
  ...ENGINE_BASE,
  tenant_id: SUMIRE_ID,
  name: "スミレ食品",
  allowed_on: "2026-11-04",
  used_man: 88,
};
const MINATO: CompanyA = {
  tenant_id: MINATO_ID,
  name: "合同会社ミナト企画",
  plan_key: "business",
  plan_name: "ビジネス",
  route: "byok",
  route_closed: "byok",
  provider: "anthropic",
  status: "unneeded",
  allowed_on: null,
  used_man: null,
  reached: false,
  plan_limit_man: 300,
  limit_man: 300,
  custom: false,
  metered_yen_per_man: 300,
  warn_percent: 80,
  told_by: null,
};
const YAMADA: CompanyA = {
  tenant_id: YAMADA_ID,
  name: "山田設計",
  plan_key: "free",
  plan_name: "無料",
  route: "bridge",
  route_closed: "managed",
  provider: null,
  status: "requested",
  allowed_on: null,
  used_man: null,
  reached: false,
  plan_limit_man: 20,
  limit_man: 20,
  custom: false,
  metered_yen_per_man: 300,
  warn_percent: 80,
  told_by: null,
};

const provider = (p: string, companies: number, used_man: number, cost_yen: number | null) => ({
  provider: p,
  companies,
  used_man,
  cost_yen,
});

/** 既定（下絵の default）：許可 2 社・申請 1 社・提供者 3 社・全社が上限内 */
export const LLM_A = {
  month: "2026-12",
  can_edit: true,
  plan_limits: PLAN_LIMITS_A,
  companies: [ENGINE_BASE, SUMIRE, MINATO, YAMADA],
  providers: [
    provider("anthropic", 2, 112, 33600),
    provider("openai", 1, 28, 7000),
    provider("google", 1, 10, 2000),
  ],
};
export type LlmA = typeof LLM_A;

/** 下絵の metered：スミレ食品が上限に届き、従量で続けている（131 / 100 万）。会社の側で「従量で続ける」を押した人が居る */
export const LLM_METERED: LlmA = {
  ...LLM_A,
  companies: [ENGINE_BASE, { ...SUMIRE, used_man: 131, reached: true, told_by: SUMIRE_TOLD_BY }, MINATO, YAMADA],
  providers: [
    provider("anthropic", 2, 148, 44400),
    provider("openai", 1, 33, 8300),
    provider("google", 1, 12, 2400),
  ],
};
/** 下絵の limit-custom：株式会社ENGINE BASE だけ 150 万に上げてある */
export const LLM_CUSTOM: LlmA = {
  ...LLM_A,
  companies: [{ ...ENGINE_BASE, limit_man: 150, custom: true }, SUMIRE, MINATO, YAMADA],
};
/** 150 → 200 万に変えた後 */
export const LLM_SAVED: LlmA = {
  ...LLM_A,
  companies: [{ ...ENGINE_BASE, limit_man: 200, custom: true }, SUMIRE, MINATO, YAMADA],
};
/** 下絵の empty：会社も使用も無い */
export const LLM_EMPTY: LlmA = { ...LLM_A, companies: [], providers: [] };
/** 山田設計を許可した後（許可した日は今日 12/27） */
export const LLM_ALLOWED: LlmA = {
  ...LLM_CUSTOM,
  companies: LLM_CUSTOM.companies.map((c) =>
    c.tenant_id === YAMADA_ID ? { ...c, status: "allowed" as const, allowed_on: "2026-12-27", used_man: 0 } : c,
  ),
};
/** 株式会社ENGINE BASE を止めた後（閉じているときに運営のキーを選んだままなので 申請あり・今月の使用 62 万は残る） */
export const LLM_STOPPED: LlmA = {
  ...LLM_CUSTOM,
  companies: LLM_CUSTOM.companies.map((c) =>
    c.tenant_id === ENGINE_BASE_ID ? { ...c, status: "requested" as const, allowed_on: null } : c,
  ),
};
/** 値段がまだ無い（従量の値段・提供者の費用が null）・会社の側で誰も「従量で続ける」を押していない */
export const LLM_NO_PRICE: LlmA = {
  ...LLM_METERED,
  companies: LLM_METERED.companies.map((c) => ({ ...c, metered_yen_per_man: null, told_by: null })),
  providers: LLM_METERED.providers.map((p) => ({ ...p, cost_yen: null })),
};

const change = (id: string, at: string, from_man: number, to_man: number, reset: boolean, reason: string) => ({
  id,
  at,
  actor_name: ME_NAME,
  from_man,
  to_man,
  reset,
  reason,
});
export const HISTORY_A = [
  change(
    "0193c5a0-0000-7000-8000-00000002025a",
    "2026-12-26T05:30:00Z",
    100,
    150,
    false,
    "問い合わせ「月末の請求書の取り込みで、今月だけ上限に届きそう」",
  ),
];
/** 1 社の上限（株式会社ENGINE BASE・150 万の個別の値・履歴 1 行） */
export const LIMIT_A = {
  tenant_id: ENGINE_BASE_ID,
  name: "株式会社ENGINE BASE",
  plan_key: "team",
  plan_name: "チーム",
  plan_limit_man: 100,
  limit_man: 150,
  custom: true,
  can_edit: true,
  history: HISTORY_A,
};
export type LimitA = typeof LIMIT_A;
/** 150 → 200 万に変えた後の答え */
export const LIMIT_SAVED: LimitA = {
  ...LIMIT_A,
  limit_man: 200,
  history: [change("0193c5a0-0000-7000-8000-00000002025b", "2026-12-27T06:05:00Z", 150, 200, false, REASON), ...HISTORY_A],
};
/** プランの値に戻した後の答え */
export const LIMIT_RESET: LimitA = {
  ...LIMIT_A,
  limit_man: 100,
  custom: false,
  history: [change("0193c5a0-0000-7000-8000-00000002025c", "2026-12-27T06:05:00Z", 150, 100, true, REASON), ...HISTORY_A],
};
/** ほかの運営の人が先に 180 万に変えていた */
export const LIMIT_LATEST: LimitA = {
  ...LIMIT_A,
  limit_man: 180,
  history: [
    { ...change("0193c5a0-0000-7000-8000-00000002025d", "2026-12-27T05:58:00Z", 150, 180, false, "先に変えた"), actor_name: SANO_NAME },
    ...HISTORY_A,
  ],
};

/** 許可の口の答え（山田設計を許可した・株式会社ENGINE BASE を止めた） */
export const PERMIT_ALLOWED = { tenant_id: YAMADA_ID, status: "allowed", allowed_on: "2026-12-27" };
export const PERMIT_STOPPED = { tenant_id: ENGINE_BASE_ID, status: "requested", allowed_on: null };

export const STEP_UP_A = { error: "forbidden", code: "STEP_UP_REQUIRED" };
export const FORBIDDEN_A = { error: "forbidden", code: "FORBIDDEN" };
export const CONFLICT_A = {
  error: "conflict",
  code: "E-OPS-027",
  detail: { by_name: SANO_NAME, at: "2026-12-27T05:58:00Z" },
};
export const NO_PLAN_LIMIT_A = { error: "conflict", code: "E-OPS-028" };
export const DOWN_A = { error: "unavailable", code: "E-PAGE-003" };

export type Reply = { status: number; body: unknown } | "abort";
export type LlmKey = "list" | "limit" | "save" | "permit";
export interface LlmMock {
  calls: string[];
  bodies: unknown[];
  /** 答え（Promise を返すと、その間は答えを止める＝読み込み中・保存中） */
  on: Record<LlmKey, (req: Request) => Reply | Promise<Reply>>;
  /** 本人確認の取り直しの口（POST /auth/step-up）の答え。既定は通る（201） */
  stepUp: () => { status: number; body: unknown };
}
const ROUTES: readonly [LlmKey, string, RegExp][] = [
  ["list", "GET", /^\/api\/v1\/ops\/llm$/],
  ["limit", "GET", /^\/api\/v1\/ops\/workspaces\/[0-9a-f-]{36}\/llm_limit$/],
  ["save", "PUT", /^\/api\/v1\/ops\/workspaces\/[0-9a-f-]{36}\/llm_limit$/],
  ["permit", "PUT", /^\/api\/v1\/ops\/workspaces\/[0-9a-f-]{36}\/llm_permit$/],
];

/** mockOps（ops-mock.ts）を呼んだ後に呼ぶ。本人確認の取り直しの口もここで差し替える */
export async function mockOpsLlm(page: Page): Promise<LlmMock> {
  const m: LlmMock = {
    calls: [],
    bodies: [],
    on: {
      list: () => ({ status: 200, body: { data: LLM_CUSTOM } }),
      limit: () => ({ status: 200, body: { data: LIMIT_A } }),
      save: () => ({ status: 200, body: { data: LIMIT_SAVED } }),
      permit: () => ({ status: 200, body: { data: PERMIT_ALLOWED } }),
    },
    stepUp: () => ({ status: 201, body: { data: { step_up_at: new Date().toISOString() } } }),
  };
  await page.route(/\/api\/v1\/(me\/security|auth\/step-up)$/, async (route: Route, req: Request) => {
    const p = new URL(req.url()).pathname;
    m.calls.push(`${req.method()} ${p}`);
    const r = p.endsWith("/me/security") ? { status: 403, body: FORBIDDEN_A } : m.stepUp();
    await route.fulfill({ status: r.status, contentType: "application/json", body: JSON.stringify(r.body) });
  });
  await page.route(/\/api\/v1\/ops\/(llm$|workspaces\/[0-9a-f-]{36}\/llm_(limit|permit)$)/, async (route: Route, req: Request) => {
    const u = new URL(req.url());
    const hit = ROUTES.find(([, method, rx]) => method === req.method() && rx.test(u.pathname));
    if (!hit) return route.fallback();
    const [key] = hit;
    m.calls.push(`${req.method()} ${u.pathname}${u.search}`);
    if (req.method() !== "GET") m.bodies.push(req.postDataJSON() as unknown);
    const r = await m.on[key](req);
    if (r === "abort") return route.abort("failed");
    await route.fulfill({
      status: r.status,
      headers: { "access-control-allow-origin": "*" },
      contentType: "application/json",
      body: JSON.stringify(r.body),
    });
  });
  return m;
}

/** 呼ばれた回数（「METHOD 道の頭」で数える） */
export const countLlm = (m: LlmMock, prefix: string): number => m.calls.filter((c) => c.startsWith(prefix)).length;
/** 本人確認が通らない時の答え（POST /auth/step-up が 401） */
export const STEP_UP_FAILED_A = { status: 401, body: { error: "unauthorized", code: "STEP_UP_FAILED" } };
/** 答えを止め、後から出せる形（読み込み中・保存中の形を見てから、release で答えを着かせる） */
export function held(): { reply: Promise<Reply>; release: (r: Reply) => void } {
  let release: (r: Reply) => void = () => undefined;
  const reply = new Promise<Reply>((resolve) => {
    release = resolve;
  });
  return { reply, release };
}
