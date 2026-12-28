// 2 段階認証で入れなくなった人の本人確認（K-2045）の、口の答え（two_factor_help）→ 部品の値。純粋な関数だけ（@/ を読まない・口を呼ばない）。
//   番号・鍵・リカバリーコードの中身は口も返さないので、ここにも出てこない
export type HelpState = "open" | "reset" | "refused";
export type CodeState = "none" | "sent" | "expired" | "locked" | "ok";
export type ContactKind = "admin" | "billing";
export type ContactMethod = "phone" | "mail" | "meet";

/** 口の答え（getOpsInquiry の two_factor_help・確かめの口 4 つと外す・断るの答え） */
export interface TwoFactorHelp {
  state: HelpState;
  requested_at: string;
  person: { name: string; email: string; workspaces: string[] };
  /** 外せる人か（「運営の人」を持つ） */
  can_reset: boolean;
  /** 確かめ方の設定を変えられる人か */
  can_settings: boolean;
  code: { required: boolean; state: CodeState; sent_at: string | null; checked_at: string | null; tries_left: number };
  contact: {
    required: boolean;
    /** 登録済みの連絡先だけ（会社の管理者・居なければ請求先） */
    candidates: { id: string; kind: ContactKind; name: string; email: string }[];
    done: {
      kind: ContactKind;
      name: string;
      method: ContactMethod;
      note: string;
      at: string;
      by_name: string;
    } | null;
  };
  /** 要る確かめが全部そろった */
  ready: boolean;
  closed: { at: string; by_name: string; reason: string } | null;
}

const isObj = (v: unknown): v is Record<string, unknown> => v !== null && typeof v === "object" && !Array.isArray(v);
const isStr = (v: unknown): v is string => typeof v === "string";
const isBool = (v: unknown): v is boolean => typeof v === "boolean";
const oneOf = (list: readonly string[], v: unknown): boolean => isStr(v) && list.includes(v);

const HELP_STATES = ["open", "reset", "refused"];
const CODE_STATES = ["none", "sent", "expired", "locked", "ok"];

/** 答えの形を確かめる（形が違えば外すボタンを出さない） */
export function isHelp(v: unknown): v is TwoFactorHelp {
  if (!isObj(v)) return false;
  const { person: p, code: c, contact: k, closed } = v;
  return (
    oneOf(HELP_STATES, v["state"]) &&
    isStr(v["requested_at"]) &&
    isBool(v["can_reset"]) &&
    isBool(v["can_settings"]) &&
    isBool(v["ready"]) &&
    isObj(p) &&
    isStr(p["name"]) &&
    isStr(p["email"]) &&
    Array.isArray(p["workspaces"]) &&
    p["workspaces"].every(isStr) &&
    isObj(c) &&
    isBool(c["required"]) &&
    oneOf(CODE_STATES, c["state"]) &&
    typeof c["tries_left"] === "number" &&
    isObj(k) &&
    isBool(k["required"]) &&
    Array.isArray(k["candidates"]) &&
    k["candidates"].every((x) => isObj(x) && isStr(x["id"]) && isStr(x["name"]) && isStr(x["email"])) &&
    (k["done"] === null || (isObj(k["done"]) && isStr(k["done"]["name"]) && isStr(k["done"]["note"]))) &&
    (closed === null || (isObj(closed) && isStr(closed["at"]) && isStr(closed["reason"])))
  );
}

export const METHODS: readonly { value: ContactMethod; label: string }[] = [
  { value: "phone", label: "電話" },
  { value: "mail", label: "メール" },
  { value: "meet", label: "会って・ビデオ通話で" },
];
export const methodLabel = (m: string): string => METHODS.find((x) => x.value === m)?.label ?? "ほか";
export const contactLabel = (c: { kind: ContactKind; name: string; email: string }): string =>
  `${c.name}（${c.kind === "admin" ? "会社の管理者" : "請求先"} ・ ${c.email}）`;

/** まだ足りない確かめの字（外すボタンが押せない訳）。そろっていれば null */
export function missingText(h: Pick<TwoFactorHelp, "code" | "contact">): string | null {
  const left = [
    ...(h.code.required && h.code.state !== "ok" ? ["① 登録のメールの番号"] : []),
    ...(h.contact.required && h.contact.done === null ? ["② 会社への確かめ"] : []),
  ];
  return left.length ? `まだ外せません。残り：${left.join("・")}` : null;
}

/** 番号の状態の字と色 */
export function codeBadge(c: Pick<TwoFactorHelp["code"], "state">): {
  tone: "neutral" | "warning" | "success" | "danger";
  text: string;
} {
  switch (c.state) {
    case "ok":
      return { tone: "success", text: "番号が合った" };
    case "sent":
      return { tone: "warning", text: "番号を待っている" };
    case "expired":
      return { tone: "neutral", text: "番号の期限が切れた" };
    case "locked":
      return { tone: "danger", text: "続けて違えたので、番号を使えなくした" };
    case "none":
      return { tone: "neutral", text: "まだ送っていない" };
  }
}

const JST_MS = 9 * 60 * 60 * 1000;
const pad = (n: number) => String(n).padStart(2, "0");
/** 日本時間の MM/DD HH:mm（読めなければ空） */
export function atText(iso: string | null): string {
  const t = iso === null ? NaN : Date.parse(iso);
  if (Number.isNaN(t)) return "";
  const d = new Date(t + JST_MS);
  return `${pad(d.getUTCMonth() + 1)}/${pad(d.getUTCDate())} ${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}`;
}

/** 返ってきた番号の書きゆれをそろえる（全角・空白・ハイフン） */
export const tidyCode = (v: string): string => v.normalize("NFKC").replace(/[\s-]+/g, "");
/** 番号の桁（口の決まりと同じ） */
export const CODE_DIGITS = 8;
export const NOTE_MAX = 500;
