// 会社モデルの口（K-2020）の断りの形。2 つの口（getCompanyModel・saveCompanyModelTemplate）が同じ形を返す。
//   403 は文を流さず欄も付けない（会社の名前も数も入れない）。503 は断りの正本（E-PAGE-003）の文
import { kanameError } from "@kaname/errors";
import type { HookReply } from "../../../contract/deps.js";

/** 管理者でない（403・FORBIDDEN・data なし） */
export function forbidden(): HookReply {
  return { status: 403, body: { error: "forbidden", code: "FORBIDDEN" } };
}

/** 読めない・書けない（503・E-PAGE-003） */
export function unavailable(): HookReply {
  const j = kanameError("E-PAGE-003").toJSON();
  return {
    status: 503,
    body: {
      error: "unavailable",
      code: j.code,
      message: j.message,
      action: j.action,
      undo: j.undo,
      support_code: j.support_code,
    },
  };
}

/** ログに出すのは SQLSTATE だけ（名前・題を出さない） */
export function sqlStateOf(e: unknown): string {
  if (e && typeof e === "object" && "code" in e) {
    const c = (e as { code?: unknown }).code;
    if (typeof c === "string" && c.length > 0) return c;
  }
  return "不明";
}

/** DB の関数の答えが「管理者でない」か */
export function isForbidden(v: unknown): boolean {
  return !!v && typeof v === "object" && (v as { error?: unknown }).error === "forbidden";
}
