// 名前を打って確かめる手続きの口（ワークスペースを消す K-830・退会する K-2027）が共に使う部品：
//   落ちた時の答え（503・E-PAGE-003）・DB の関数の断りの分け方・打った名前の読み方（入口の正規化の前の値）。
//   ログには場所と例外の種類だけを書く（名前・人の id を出さない）
import { kanameError } from "@kaname/errors";
import type { HookArgs, HookReply } from "../../../contract/deps.js";

/** 打つ名前の上限（契約の VALUE_RANGES） */
export const CONFIRM_MAX = 100;
export const FORBIDDEN: HookReply = { status: 403, body: { error: "forbidden", code: "FORBIDDEN" } };

export type GuardAnswer = { status?: number; code?: string };
export type DownReply = (where: string, e: unknown) => HookReply;

/** 例外の種類だけ（DB の番号か名前）。文や値はログに出さない */
const kindOf = (e: unknown): string => {
  const x = e as { code?: unknown; name?: unknown } | null;
  return typeof x?.code === "string" ? x.code : typeof x?.name === "string" ? x.name : "Error";
};

/** 取引が落ちた時の答え。tag はログの頭の印（どの手続きか） */
export const downWith =
  (tag: string): DownReply =>
  (where, e) => {
    console.error(`[${tag}] ${where}の取引が落ちた（${kindOf(e)}）`);
    const x = kanameError("E-PAGE-003").toJSON();
    return { status: 503, body: { error: "unavailable", code: "E-PAGE-003", message: x.message, action: x.action } };
  };

/** 関数の断り → 答え。409 には field・details を付けない */
export const refusalWith =
  (conflicts: ReadonlySet<string>, down: DownReply) =>
  (v: GuardAnswer | undefined): HookReply => {
    if (v?.status === 409 && v.code && conflicts.has(v.code))
      return { status: 409, body: kanameError(v.code).toJSON() };
    if (v?.status === 403) return FORBIDDEN;
    return down("答えの形が違う", new Error("unknown answer"));
  };

/** 打った名前を読む。名前は打ったとおりに比べるので、入口の正規化（NFKC・前後の空白を落とす）の前の値を読む
 *  （全角・空白の打ち間違いを 409 にする・K830-API-003）。NUL・知らない欄・型の誤りは入口が正規化の後の値で先に断っている。
 *  欄が無い・1〜100 字の外は 422 の答えを返す（契約の x-required-by: hooks） */
export async function confirmNameOf(a: HookArgs): Promise<string | HookReply> {
  const raw = (await a.c.req.json().catch(() => ({}))) as Record<string, unknown>;
  const confirm = typeof raw["confirm_name"] === "string" ? raw["confirm_name"] : a.input["confirm_name"];
  if (typeof confirm === "string" && confirm.length >= 1 && [...confirm].length <= CONFIRM_MAX) return confirm;
  return {
    status: 422,
    body: {
      error: "validation_failed",
      code: "VALIDATION_ERROR",
      details: [{ field: "confirm_name", message: `1〜${CONFIRM_MAX} 字` }],
    },
  };
}
