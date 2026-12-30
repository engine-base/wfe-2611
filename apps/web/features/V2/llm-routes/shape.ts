// AI の動かし方 /settings/llm（K-2024）：口 getLlmRoutes の答えを、下絵の部品（views.tsx）が受ける値に直す決まり。
//   React を読まない・口を呼ばない。道と提供者の字・並びは答え（台帳の行）から来る。ここは並びや名前を持たない。
//   日は日本時間で数える（UTC 12/15 15:30 は日本時間 12/16）。字は下絵 sample.ts が正
import type { KeyState, KeyView, RouteAlert, RouteOption, UsageView } from "./views";

export interface LlmRouteRow {
  key: string;
  label: string;
  note: string;
  selectable: boolean;
  /** 選べない訳（選べる道は null） */
  reason: string | null;
}
export interface LlmDefaultRouteRow extends LlmRouteRow {
  /** 運営の許可が要る道 */
  needs_allow: boolean;
  /** 各自の側（各自の PC の Bridge）で動く道 */
  member_side: boolean;
}
export interface LlmKeyRow {
  provider: string;
  label: string;
  state: "valid" | "none" | "invalid";
  by: string | null;
  since: string | null;
  checked_at: string | null;
  alert_acknowledged: boolean;
}
export interface LlmRoutesAnswer {
  default_route: string;
  offline_route: string;
  routes: LlmDefaultRouteRow[];
  offline_routes: LlmRouteRow[];
  managed_allowed: boolean;
  keys: LlmKeyRow[];
  usage: {
    period_start: string;
    managed: { tokens: number; limit: number | null };
    byok: { provider: string; label: string; tokens: number }[];
  };
  overage_acknowledged: boolean;
}

/** 部品に渡す丸の行（views の RouteOption と同じ形） */
export type LlmOption = RouteOption;
export interface LlmOptions {
  defaults: LlmOption[];
  offline: LlmOption[];
  /** 各自の側の道の key（これを選んでいる間だけ、各自がつなぐ場所の案内を出す） */
  memberRoutes: string[];
}

const MAN = 10_000;
const JST_MS = 9 * 60 * 60 * 1000;
const PILL_ALLOWED = "運営の許可あり";
const PILL_NEEDED = "運営の許可が要ります";
/** 許可がまだ無い会社に、どう頼むかと、許可の後にどうなるか（K-2071） */
const ASK_OPS =
  "使うには、「困ったとき・お知らせ」から運営に問い合わせて許可を頼んでください。許可されると、ここで選べるようになります。";
const MANAGED = "運営マネージド";
const BYOK_NOTE = "参考・上限なし。費用は会社へ請求";
const NO_LIMIT = "上限は決まっていません";
const OVER_TAIL = "上限に届くと、運営マネージドの AI は止まります";
const REACHED = "運営マネージドが今月の上限に届いたので、止まっています。使う AI を選び直してください";
export const KEY_ALERT_TITLE = "会社の API キーが無効です";
export const OVER_ALERT_TITLE = "運営マネージドが今月の上限に届きました";
/** 会話やチケットから、枠切れで移されて来た時の帯の題（K-2042・来た訳の 1 文）。OVER_ALERT_TITLE の代わりに出す（帯は 1 本のまま） */
export const QUOTA_ALERT_TITLE = "今月の会社の AI の枠を使い切って止まったので、使う AI をここで選び直してください";
export const BACK_ACT = "Bridge に戻す";
const KEY_STATE: Record<LlmKeyRow["state"], KeyState> = { valid: "有効", none: "未登録", invalid: "無効" };

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null;

/** 口の答えが、この画面が読む形か（欄が欠けた答えは読めなかった扱いにする） */
export function isLlmRoutesAnswer(v: unknown): v is LlmRoutesAnswer {
  if (!isObj(v) || !isObj(v["usage"]) || !isObj(v["usage"]["managed"])) return false;
  return (
    typeof v["default_route"] === "string" &&
    typeof v["offline_route"] === "string" &&
    Array.isArray(v["routes"]) &&
    Array.isArray(v["offline_routes"]) &&
    Array.isArray(v["keys"]) &&
    Array.isArray(v["usage"]["byok"]) &&
    typeof v["usage"]["managed"]["tokens"] === "number"
  );
}

/** 千の位で切り捨てた 万 の字（620000 → "62"・185000 → "18.5"・9999 → "0.9"） */
export const manText = (tokens: number): string => String(Math.floor(tokens / 1000) / 10);

const optionOf = (r: LlmRouteRow, needsAllow: boolean): LlmOption => {
  const base = { value: r.key, label: r.label, note: r.note };
  if (!r.selectable) return { ...base, disabled: true, pill: PILL_NEEDED, pillTone: "neutral" };
  return needsAllow ? { ...base, pill: PILL_ALLOWED, pillTone: "success" } : base;
};

export function optionsOf(a: LlmRoutesAnswer): LlmOptions {
  return {
    defaults: a.routes.map((r) =>
      optionOf(r.needs_allow && !r.selectable ? { ...r, note: `${r.note}${ASK_OPS}` } : r, r.needs_allow),
    ),
    offline: a.offline_routes.map((r) => optionOf(r, false)),
    memberRoutes: a.routes.filter((r) => r.member_side).map((r) => r.key),
  };
}

/** "2026-12-16" → "12/16"（頭の 0 は付けない） */
const dayText = (ymd: string): string => {
  const m = /^\d{4}-(\d{2})-(\d{2})/.exec(ymd);
  return m ? `${Number(m[1])}/${Number(m[2])}` : ymd;
};
/** 日本時間の年・月・日・時・分 */
const jstOf = (iso: string): { y: number; m: number; d: number; hh: number; mm: number } => {
  const t = new Date(new Date(iso).getTime() + JST_MS);
  return {
    y: t.getUTCFullYear(),
    m: t.getUTCMonth() + 1,
    d: t.getUTCDate(),
    hh: t.getUTCHours(),
    mm: t.getUTCMinutes(),
  };
};
const two = (n: number): string => String(n).padStart(2, "0");
const checkedText = (iso: string): string => {
  const t = jstOf(iso);
  return `${t.m}/${t.d} ${two(t.hh)}:${two(t.mm)}`;
};

export function keysOf(a: LlmRoutesAnswer): KeyView[] {
  return a.keys.map((k) => ({
    provider: k.label,
    state: KEY_STATE[k.state],
    ...(k.state !== "none" && k.by ? { by: k.by } : {}),
    ...(k.state !== "none" && k.since ? { since: dayText(k.since) } : {}),
    ...(k.state !== "none" && k.checked_at ? { checked: checkedText(k.checked_at) } : {}),
  }));
}

/** 小窓の相手の提供者の key。open＝有効でない最初（全部有効なら最初）・invalid＝無効の最初 */
export function keyTargetOf(a: LlmRoutesAnswer, want: "open" | "invalid"): string | null {
  if (want === "invalid") return a.keys.find((k) => k.state === "invalid")?.provider ?? null;
  return (a.keys.find((k) => k.state !== "valid") ?? a.keys[0])?.provider ?? null;
}

const reached = (a: LlmRoutesAnswer): boolean => {
  const { tokens, limit } = a.usage.managed;
  return limit !== null && tokens >= limit;
};

export function usageRowsOf(a: LlmRoutesAnswer): UsageView[] {
  const { tokens, limit } = a.usage.managed;
  const managed: UsageView =
    limit === null
      ? { label: MANAGED, text: `${manText(tokens)} 万トークン`, note: NO_LIMIT }
      : {
          label: MANAGED,
          text: `${manText(tokens)} 万 / ${manText(limit)} 万トークン`,
          meter: { value: tokens, max: limit, ...(tokens >= limit ? { tone: "danger" as const } : {}) },
        };
  return [
    managed,
    ...a.usage.byok.map((b) => ({
      label: `会社の API キー（${b.label}）`,
      note: BYOK_NOTE,
      text: `${manText(b.tokens)} 万トークン`,
    })),
  ];
}

/** 上限までの見通し。上限が無い・量が 0 なら出さない */
export function forecastOf(a: LlmRoutesAnswer, nowIso: string): string | undefined {
  const { tokens, limit } = a.usage.managed;
  if (limit === null || tokens <= 0) return undefined;
  if (tokens >= limit) return REACHED;
  const now = jstOf(nowIso);
  const lastDay = new Date(Date.UTC(now.y, now.m, 0)).getUTCDate();
  const reachDay = Math.ceil(limit / (tokens / now.d));
  const when = reachDay <= lastDay ? `このペースなら ${now.m}/${reachDay} に上限に届きます。` : "";
  return `運営マネージドが ${Math.round((tokens / limit) * 100)}% です。${when}${OVER_TAIL}`;
}

/** 無効と分かって、まだ片づけていないキー */
export const openKeyAlerts = (a: LlmRoutesAnswer): LlmKeyRow[] =>
  a.keys.filter((k) => k.state === "invalid" && !k.alert_acknowledged);

/** 注意の帯（キー → 上限の順）。fromQuota＝枠切れで移されて来た：上限の帯を先頭に、来た訳の題で出す（前に片づけた帯でも出す・K-2042） */
export function alertsOf(a: LlmRoutesAnswer, fromQuota = false): RouteAlert[] {
  const bad = openKeyAlerts(a);
  const keyAlert: RouteAlert[] =
    bad.length > 0
      ? [
          {
            title: KEY_ALERT_TITLE,
            body: `${bad.map((k) => k.label).join("・")} のキーが無効です（提供者が受け付けませんでした）。新しいキーを預けるか、動かす道を Bridge ${a.managed_allowed ? "か運営マネージド" : ""}に戻してください。動いていた仕事は止めてあります。`,
            acts: ["新しいキーを預ける", BACK_ACT],
          },
        ]
      : [];
  const overAlert: RouteAlert[] =
    reached(a) && (fromQuota || !a.overage_acknowledged)
      ? [
          {
            title: fromQuota ? QUOTA_ALERT_TITLE : OVER_ALERT_TITLE,
            body: `今月の上限（${manText(a.usage.managed.limit ?? 0)} 万トークン）に届いたので、運営マネージドの AI は止まっています。動かす道を、各自の PC の Bridge か会社の API キーに変えてください。`,
            acts: [BACK_ACT],
          },
        ]
      : [];
  return fromQuota ? [...overAlert, ...keyAlert] : [...keyAlert, ...overAlert];
}

/** 「Bridge に戻す」で送る体：動かす道は各自の側の最初の道・PC が閉じているときは今のまま。各自の側の道が無ければ null */
export function backToBridgeBody(a: LlmRoutesAnswer): { default_route: string; offline_route: string } | null {
  const member = a.routes.find((r) => r.member_side);
  return member ? { default_route: member.key, offline_route: a.offline_route } : null;
}
