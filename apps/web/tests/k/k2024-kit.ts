// K-2024「AI の動かし方（/settings/llm）」の画面の試験 2 本（k2024-llm-routes.spec.ts・k2024-llm-keys.spec.ts）が読む道具。
//   答えの見本（下絵 /dev/mock/v2/v2-llm-routes の default と同じ値）・6 つの口と稼働状況の差し替え・部品の探し方を 1 か所に置く。
//   口の記録（届いた体・回数・順）は、試験の側で expect.poll で待ってから見る。固定の待ちは使わない。
//   テストはチケットを作る人が書き、実装する人は変えない（D-128.125）
import type { Page, Route } from "@playwright/test";

export const PATH = "/settings/llm";
export const MOCK = "/dev/mock/v2/v2-llm-routes";
export const MAN = 10_000;
export const SEC = 'section[aria-labelledby="llm-routes-title"]';
export const CARDS = [
  "このワークスペースの AI を動かす道",
  "PC が閉じているとき",
  "会社の API キー",
  "今月の使用量と上限",
];
export const OVER_TITLE = "運営マネージドが今月の上限に届きました";
export const KEY_TITLE = "会社の API キーが無効です";
/** 正本（packages/errors の catalog）の E-PAGE-003 の文の頭 */
export const PAGE_003 = "Kaname の調子が悪くなっています";
/** 試験が小窓に入れる字（本物の形ではない。頁に残らない事を見るための印） */
export const TYPED_KEY = "k2024-ui-typed-key-0123456789";

export type Reason = null | "not_allowed";
export interface RouteRow {
  key: string;
  label: string;
  note: string;
  selectable: boolean;
  reason: Reason;
  needs_allow?: boolean;
  member_side?: boolean;
}
export interface KeyRow {
  provider: string;
  label: string;
  state: "valid" | "none" | "invalid";
  by: string | null;
  since: string | null;
  checked_at: string | null;
  alert_acknowledged: boolean;
}
export interface Answer {
  default_route: string;
  offline_route: string;
  routes: RouteRow[];
  offline_routes: RouteRow[];
  managed_allowed: boolean;
  keys: KeyRow[];
  usage: {
    period_start: string;
    managed: { tokens: number; limit: number | null };
    byok: { provider: string; label: string; tokens: number }[];
  };
  overage_acknowledged: boolean;
}
export interface Reply {
  status: number;
  body: unknown;
}
export const ok = (data: Answer): Reply => ({ status: 200, body: { data } });
export const fail = (status: number, code: string, more: Record<string, unknown> = {}): Reply => ({
  status,
  body: { error: "failed", code, ...more },
});

const noKey = (provider: string, label: string): KeyRow => ({
  provider,
  label,
  state: "none",
  by: null,
  since: null,
  checked_at: null,
  alert_acknowledged: false,
});
/** 預けた形のキー（預けた日 12/16・最終確認 12/16 10:02＝日本時間） */
export const validKey = (provider: string, label: string): KeyRow => ({
  provider,
  label,
  state: "valid",
  by: "高本 聖斗",
  since: "2026-12-16",
  checked_at: "2026-12-16T01:02:00Z",
  alert_acknowledged: false,
});
/** 無効と分かったキー（最終確認 12/26 08:40＝日本時間） */
export const invalidKey = (provider: string, label: string, acked = false): KeyRow => ({
  ...validKey(provider, label),
  state: "invalid",
  checked_at: "2026-12-25T23:40:00Z",
  alert_acknowledged: acked,
});

/** 動かす道の並び。managed は運営の許可で選べるかが変わる */
export const routesOf = (allowed: boolean): Pick<Answer, "routes" | "offline_routes" | "managed_allowed"> => ({
  routes: [
    {
      key: "bridge",
      label: "メンバー各自の PC の Bridge",
      note: "各自の PC が開いている間に、各自の契約で動きます。費用は Kaname の請求に乗りません。",
      selectable: true,
      reason: null,
      needs_allow: false,
      member_side: true,
    },
    {
      key: "byok",
      label: "会社の API キー（Anthropic・OpenAI・Google）",
      note: "PC が閉じていても、Kaname のサーバーで動きます。費用は提供者から会社へ請求されます。",
      selectable: true,
      reason: null,
      needs_allow: false,
      member_side: false,
    },
    {
      key: "managed",
      label: "運営マネージド",
      note: "運営のキーで動きます。プランの上限まで使えます。上限に届くと止まります。",
      selectable: allowed,
      reason: allowed ? null : "not_allowed",
      needs_allow: true,
      member_side: false,
    },
  ],
  offline_routes: [
    {
      key: "wait",
      label: "待つ（PC が開いたら順に片づける）",
      note: "外に出るものは止まったままです。",
      selectable: true,
      reason: null,
    },
    {
      key: "byok",
      label: "会社の API キーで動かす",
      note: "Kaname のサーバーで動きます。承認が要るものは承認待ちで止まります。",
      selectable: true,
      reason: null,
    },
    {
      key: "managed",
      label: "運営マネージドで動かす",
      note: "上限に近づくと、管理者にお知らせが届きます。",
      selectable: allowed,
      reason: allowed ? null : "not_allowed",
    },
  ],
  managed_allowed: allowed,
});

/** 下絵の default と同じ値の答え：Bridge・待つ・Anthropic のキーが有効・62 万／100 万・会社のキー 18 万 */
export const BASE: Answer = {
  default_route: "bridge",
  offline_route: "wait",
  ...routesOf(true),
  keys: [validKey("anthropic", "Anthropic"), noKey("openai", "OpenAI"), noKey("google", "Google")],
  usage: {
    period_start: "2026-12-01",
    managed: { tokens: 62 * MAN, limit: 100 * MAN },
    byok: [{ provider: "anthropic", label: "Anthropic", tokens: 18 * MAN }],
  },
  overage_acknowledged: false,
};
export const used = (base: Answer, tokens: number, limit: number | null): Answer => ({
  ...base,
  usage: { ...base.usage, managed: { tokens, limit } },
});
export const withKey = (base: Answer, key: KeyRow): Answer => ({
  ...base,
  keys: base.keys.map((x) => (x.provider === key.provider ? key : x)),
});
export const keyNone = noKey;

export interface Api {
  gets: number;
  puts: Record<string, unknown>[];
  acks: number;
  /** 預ける口に届いた物（提供者と体） */
  keyPuts: { provider: string; body: Record<string, unknown> }[];
  /** 失効の口・キーの知らせを片づける口に届いた提供者 */
  keyDeletes: string[];
  keyAcks: string[];
  /** 口に届いた順（"get"・"put"・"ack"・"key-put"・"key-delete"・"key-ack"） */
  order: string[];
  /** いま返す答え（書く口が通ると、既定の答え方がここを替える） */
  now: Answer;
  get: () => Reply;
  put: (body: Record<string, unknown>) => Reply;
  ack: () => Reply;
  keyPut: (provider: string, body: Record<string, unknown>) => Reply;
  keyDelete: (provider: string) => Reply;
  keyAck: (provider: string) => Reply;
  /** 保存・預ける口の答えを止める（返した関数で放す） */
  hold: () => () => void;
  /** 稼働状況の答え */
  status: () => Reply;
}
export const NORMAL = {
  components: [
    { key: "web", label: "画面", state: "normal" },
    { key: "runs", label: "分身の実行", state: "normal" },
    { key: "pc", label: "PC とのつながり", state: "normal" },
  ],
  bands: [],
  maintenance_now: null,
};
export const runsDown = {
  ...NORMAL,
  components: NORMAL.components.map((c) => (c.key === "runs" ? { ...c, state: "down" } : c)),
};

/** 6 つの口と稼働状況を差し替える。本人の Bridge（127.0.0.1:38617）には届かせない */
export async function mock(page: Page, first: Answer): Promise<Api> {
  let gate: Promise<void> | null = null;
  const labelOf = (provider: string): string => api.now.keys.find((x) => x.provider === provider)?.label ?? provider;
  const api: Api = {
    gets: 0,
    puts: [],
    acks: 0,
    keyPuts: [],
    keyDeletes: [],
    keyAcks: [],
    order: [],
    now: first,
    get: () => ok(api.now),
    put: (body) => {
      api.now = {
        ...api.now,
        default_route: String(body["default_route"]),
        offline_route: String(body["offline_route"]),
      };
      return ok(api.now);
    },
    ack: () => {
      api.now = { ...api.now, overage_acknowledged: true };
      return ok(api.now);
    },
    keyPut: (provider) => {
      api.now = withKey(api.now, validKey(provider, labelOf(provider)));
      return ok(api.now);
    },
    keyDelete: (provider) => {
      api.now = withKey(api.now, noKey(provider, labelOf(provider)));
      return ok(api.now);
    },
    keyAck: (provider) => {
      api.now = {
        ...api.now,
        keys: api.now.keys.map((x) => (x.provider === provider ? { ...x, alert_acknowledged: true } : x)),
      };
      return ok(api.now);
    },
    hold: () => {
      let open = () => {};
      gate = new Promise<void>((r) => (open = r));
      return () => open();
    },
    status: () => ({ status: 200, body: { data: NORMAL } }),
  };
  const send = (route: Route, r: Reply) =>
    route.fulfill({ status: r.status, contentType: "application/json", body: JSON.stringify(r.body) });
  await page.route(/127\.0\.0\.1:38617/, (r) => r.fulfill({ status: 404, body: "" }));
  await page.route(/\/api\/v1\/service-status$/, (route) => send(route, api.status()));
  await page.route(/\/api\/v1\/llm-routes\/keys\/([^/]+)\/alert-ack$/, async (route, req) => {
    const provider = /keys\/([^/]+)\/alert-ack$/.exec(new URL(req.url()).pathname)![1]!;
    api.keyAcks.push(provider);
    api.order.push("key-ack");
    await send(route, api.keyAck(provider));
  });
  await page.route(/\/api\/v1\/llm-routes\/keys\/([^/]+)$/, async (route, req) => {
    const provider = /keys\/([^/]+)$/.exec(new URL(req.url()).pathname)![1]!;
    if (req.method() === "DELETE") {
      api.keyDeletes.push(provider);
      api.order.push("key-delete");
      return send(route, api.keyDelete(provider));
    }
    const body = (req.postDataJSON() as Record<string, unknown> | null) ?? {};
    api.keyPuts.push({ provider, body });
    api.order.push("key-put");
    if (gate) await gate;
    return send(route, api.keyPut(provider, body));
  });
  await page.route(/\/api\/v1\/llm-routes\/overage-ack$/, async (route) => {
    api.acks += 1;
    api.order.push("ack");
    await send(route, api.ack());
  });
  await page.route(/\/api\/v1\/llm-routes$/, async (route, req) => {
    if (req.method() === "GET") {
      api.gets += 1;
      api.order.push("get");
      return send(route, api.get());
    }
    const body = (req.postDataJSON() as Record<string, unknown> | null) ?? {};
    api.puts.push(body);
    api.order.push("put");
    if (gate) await gate;
    return send(route, api.put(body));
  });
  return api;
}

export const card = (page: Page, name: string) => page.getByRole("region", { name, exact: true });
export const radio = (page: Page, group: "llm-default" | "llm-offline", value: string) =>
  page.locator(`${SEC} input[type="radio"][name="${group}"][value="${value}"]`);
export const rowOf = (page: Page, group: "llm-default" | "llm-offline", value: string) =>
  // has は行の中から探すので、外の節（SEC）を頭に付けない
  page.locator(`${SEC} .k-set-row`, {
    has: page.locator(`input[type="radio"][name="${group}"][value="${value}"]`),
  });
export const saveBtn = (page: Page) => page.locator(SEC).getByRole("button", { name: "保存する", exact: true });
export const usageCard = (page: Page) => card(page, "今月の使用量と上限");
export const keysCard = (page: Page) => card(page, "会社の API キー");
export const keyRow = (page: Page, label: string) => keysCard(page).locator(".k-set-row", { hasText: label });
/** 行の操作（aria-label は「<提供者>：<操作>」） */
export const keyAct = (page: Page, label: string, act: string) =>
  keysCard(page).getByRole("button", { name: `${label}：${act}`, exact: true });
/** 注意の帯（題で選ぶ） */
export const bandOf = (page: Page, title: string) => page.locator(`${SEC} .k-band`, { hasText: title });
/** いちばん新しい知らせ（知らせの置き場は新しい物を先頭に足す。断りの知らせは自分で閉じるまで後ろに残る） */
export const newest = (page: Page) => page.locator(".k-toast").first();
export const bandBtn = (page: Page, name: string) => page.locator(SEC).getByRole("button", { name, exact: true });
/** 「キーを預ける」の小窓と、その中の欄・ボタン */
export const dialog = (page: Page) => page.getByRole("dialog", { name: "会社の API キーを預ける" });
export const keyInput = (page: Page) => dialog(page).locator('input[name="llm-api-key"]');
export const dialogBtn = (page: Page, name: string) => dialog(page).getByRole("button", { name, exact: true });
