// スキルの口（K-2021）の答え：DB の関数の答え → 口の答え。
//   断りの言葉：forbidden → 403 FORBIDDEN／not_found → 404 NOT_FOUND（体は error と code だけ＝在るかを漏らさない）／
//     workspace_off → 409 E-SKILL-001／no_login → 409 E-SKILL-002／not_using → 409 E-SKILL-003／same_key → 409 E-SKILL-004／same → 409 E-SKILL-005／hook_stop（運営のフック・K-2032）→ 409 E-SKILL-006／
//     知らない言葉・形の違う答え・例外 → 503 E-PAGE-003。断りの体にスキルの名前も id も入れない
import type { HookReply } from "../../../contract/deps.js";
import { fnCaller, forbidden, unavailable, type Outcome } from "../../F9/settings/fn-reply.js";

export type Row = Record<string, unknown>;

const CONFLICTS: Readonly<Record<string, string>> = {
  workspace_off: "E-SKILL-001",
  no_login: "E-SKILL-002",
  not_using: "E-SKILL-003",
  same_key: "E-SKILL-004",
  same: "E-SKILL-005",
  hook_stop: "E-SKILL-006",
};

export const gone = (): HookReply => ({ status: 404, body: { error: "not_found", code: "NOT_FOUND" } });

export type Refuse = (error: unknown) => HookReply;

/** 関数が返した断りの言葉 → 口の答え（409 を持たない口：読む・全員の切り替え・配る） */
export function plainRefusal(error: unknown): HookReply {
  if (error === "forbidden") return forbidden();
  if (error === "not_found") return gone();
  return unavailable();
}

/** 関数が返した断りの言葉 → 口の答え（409 を持つ口：自分の切り替え・残す・作る・版を出す） */
export function refusal(error: unknown): HookReply {
  const code = typeof error === "string" ? CONFLICTS[error] : undefined;
  return code ? { status: 409, body: { error: "conflict", code } } : plainRefusal(error);
}

const asRow = (v: unknown): Row | null =>
  v !== null && typeof v === "object" && !Array.isArray(v) ? (v as Row) : null;

/** { ok, row } を返す関数の答え → { data: row }（切り替える・残す）。断りの言葉の読み方は口ごとに渡す */
export function rowAnswer(okStatus: number, refuse: Refuse): (v: Outcome | undefined) => HookReply {
  return (v) => {
    const r = asRow(v);
    if (!r) return unavailable();
    if ("error" in r) return refuse(r["error"]);
    return asRow(r["row"]) ? { status: okStatus, body: { data: r["row"] } } : unavailable();
  };
}

/** { data, meta? } を返す関数の答え → そのまま（読む） */
export function listAnswer(v: Outcome | undefined): HookReply {
  const r = asRow(v);
  if (!r) return unavailable();
  if ("error" in r) return plainRefusal(r["error"]);
  if (!Array.isArray(r["data"])) return unavailable();
  const meta = asRow(r["meta"]);
  return { status: 200, body: meta ? { data: r["data"], meta } : { data: r["data"] } };
}

/** 関数を 1 つの取引で呼ぶ（例外は 503・ログにスキルの名前を出さない） */
export const callSkillFn = fnCaller("member-skills");
