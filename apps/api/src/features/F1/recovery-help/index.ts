// K-2045 2 段階認証で入れなくなった：運営に問い合わせる（契約の口 requestRecoveryHelp・POST /api/v1/auth/recovery/help）。
//   パスワードを通った直後の待ちの印（pending・5 分）で、問い合わせを本人の口座に結ぶ。待ちの印は使い終わりにしない（コードが見つかれば同じ印で入れる）。
//   上限（1 分に 10 回・IP ごと）と入力の形（strict・ほかの欄は 422）は契約の入口（op.ts）が先に確かめる。
//   ① 待ちの印から本人を引く（pendingUser）。切れた・でたらめ → 401・E-AUTH-013
//   ② app.two_factor_help_request（関門 C2）が受信箱に問い合わせを作る（開いている頼みが在れば文だけ足す）。
//      会社の人が無い → 403・E-AUTH-007（ログインと同じ）／送りすぎ → 429・retry_after_sec
//   ③ 新しい頼みのときだけ、登録のメールに受け付けた事を知らせる（心当たりが無い本人が気づけるように・関門 C6 の送出の口）。送れなくても頼みは残す
//   ④ 201 { data: { received: true } }。新しい・重なり・メールの成否を答えで出し分けない
//   ⑤ 予期しない例外は 500・E-PAGE-003。ログにメール・待ちの印・書いた文・IP を出さない（宛先は mailTag の印）
import { countryOf } from "@kaname/auth/device";
import { mailTag } from "@kaname/auth/signup";
import { pendingUser } from "@kaname/auth/two_factor";
import type { HookArgs, HookReply } from "../../../contract/deps.js";
import type { HookMailer } from "../../../hooks/registry.js";
import { rawBody } from "../../F5/delegate/bridge.js";
import { kindOf, reply, type LoginDeps } from "../login/shared.js";
import { helpReceivedMail } from "./mail.js";

export interface RecoveryHelpDeps {
  /** 業務の接続（app.two_factor_help_request） */
  appPool: LoginDeps["appPool"];
  /** 認証の接続（待ちの印から本人を引く） */
  authPool: LoginDeps["authPool"];
  mailer?: HookMailer;
  /** 運営の連絡先（メールの本文に書く。ログインの口の ops_email と同じ値） */
  config: { opsEmail: string };
}

interface Requested {
  data?: { fresh: boolean; email: string | null };
  error?: string;
  retry_after_sec?: number;
}

export function recoveryHelpFeature(d: RecoveryHelpDeps) {
  /** 前処理（入口の strict な形の確かめより前）：待ちの印が無い・文字でない・空は 422（verifySignInCode と同じ） */
  const input = (raw: unknown): { input: Record<string, unknown> } | { reply: HookReply } => {
    const b = raw && typeof raw === "object" && !Array.isArray(raw) ? (raw as Record<string, unknown>) : {};
    const p = b["pending"];
    if (typeof p !== "string" || p.trim() === "")
      return {
        reply: {
          status: 422,
          body: {
            error: "validation_failed",
            code: "VALIDATION_ERROR",
            details: [{ field: "pending", message: "待ちの印が要る" }],
          },
        },
      };
    return { input: b };
  };

  const tellReceived = async (email: string): Promise<void> => {
    try {
      if (!d.mailer) throw new Error("メールの送出先が無い");
      await d.mailer({ to: email, ...helpReceivedMail(d.config.opsEmail) });
    } catch (e) {
      console.error(`[recovery-help] 受け付けのメールを送れなかった → ${mailTag(email)}: ${kindOf(e)}`);
    }
  };

  const request = async (a: HookArgs): Promise<HookReply> => {
    try {
      const userId = await pendingUser(d.authPool, String(a.input["pending"]));
      if (!userId) return reply(401, "E-AUTH-013");
      // 人が読む文なので、入口の NFKC で変わる前の打ったままの字を残す（形は入口が先に見ている）
      const typed = (await rawBody(a))["note"];
      const note = typeof a.input["note"] === "string" && typeof typed === "string" ? typed : null;
      const r = await d.appPool.query<{ v: Requested }>("select app.two_factor_help_request($1, $2, $3) as v", [
        userId,
        note,
        countryOf(a.c.req.raw.headers),
      ]);
      const v = r.rows[0]!.v;
      if (v.error === "blocked") return reply(403, "E-AUTH-007", { detail: { ops_email: d.config.opsEmail } });
      if (v.error === "limited")
        return {
          status: 429,
          body: { error: "rate_limited", code: "RATE_LIMITED", retry_after_sec: v.retry_after_sec ?? 60 },
        };
      if (!v.data) throw new Error("知らない答え");
      if (v.data.fresh && v.data.email) await tellReceived(v.data.email);
      return { status: 201, body: { data: { received: true } } };
    } catch (e) {
      console.error(`[recovery-help] 問い合わせを受け付ける途中で落ちた（${kindOf(e)}）`);
      return reply(500, "E-PAGE-003");
    }
  };

  return { input, request };
}
