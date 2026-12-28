// K-2045 運営が、2 段階認証で入れなくなった人を確かめて外す（受信箱の 1 件の中・関門 C2・D-128.61・D-156.3・D-128.108）。
//   口：sendOpsRecoveryCode・checkOpsRecoveryCode（① 登録のメールの番号）／saveOpsRecoveryContact（② 会社への確かめ）／
//       resetOpsTwoFactor（③ 外す・本人確認の取り直し）／refuseOpsRecovery（断る）／getOpsRecoverySettings・updateOpsRecoverySettings（要る確かめ）
//   入口が ops の印・できること・本人確認の取り直し・入力の形・回数を先に見る。関数（20261229010000_two_factor_help.sql）が頭で ops_require（2 層目）。
//   番号は 8 けた。DB にはハッシュだけを置き、答え・記録・ログのどこにも出さない（出すのは本人へのメールの本文だけ）。
//   番号のメールは同じ取引の中で送り、送れなければ取引ごと戻して 503（送ったと言わない・G-15）。
//   外した・断った後のメールは commit の後に送る：送れなくても済んだ事は戻さず、答えの mail_failed で画面に出す
import { createHash, randomInt } from "node:crypto";
import type pg from "pg";
import { mailTag } from "@kaname/auth/signup";
import { isUuid } from "@kaname/contracts";
import { kanameError } from "@kaname/errors";
import type { HookArgs, HookReply } from "../../../contract/deps.js";
import type { HookMailer } from "../../../hooks/registry.js";
import { opsDbReply, opsDown, opsErrorWord, opsInvalid, opsTx, opsTyped } from "../ops/db.js";
import { codeMail, refusedMail, resetAdminMail, resetSelfMail, type RecoveryMail } from "./mail.js";

const WHERE = "ops-recovery";
export const CODE_DIGITS = 8;

export interface OpsRecoveryDeps {
  appPool: pg.Pool;
  mailer?: HookMailer;
  config: { opsEmail: string };
}

interface Mail {
  kind: "code" | "reset_self" | "reset_admin" | "refused";
  email: string;
  person?: string;
  workspace?: string;
}
interface Answer {
  data?: Record<string, unknown>;
  mails?: Mail[];
  error?: string;
  retry_after_sec?: number;
}

/** 送れなかった（取引ごと戻すための例外） */
class NotSent extends Error {
  constructor() {
    super("送れなかった");
    this.name = "NotSent";
  }
}

/** 番号のハッシュ（問い合わせの id を混ぜる：同じ番号でも頼みごとに違う） */
export const codeHash = (inquiryId: string, code: string): string =>
  createHash("sha256").update(`${inquiryId.toLowerCase()}:${code}`).digest("hex");
const newCode = (): string => String(randomInt(0, 10 ** CODE_DIGITS)).padStart(CODE_DIGITS, "0");

/** 正本のエラー。detail は付けない */
const flat = (status: number, code: string): HookReply => {
  const body: Record<string, unknown> = { ...kanameError(code).toJSON() };
  delete body["detail"];
  return { status, body };
};

/** 関数の断りの言葉 → 答え。知らない言葉は止める側（503） */
function refusal(r: Answer): HookReply {
  switch (r.error) {
    case "taken":
      return flat(409, "E-OPS-005");
    case "wrong":
      return flat(422, "E-OPS-029");
    case "expired":
      return flat(409, "E-OPS-030");
    case "not_ready":
      return flat(409, "E-OPS-031");
    case "closed":
    case "checked":
    case "contact":
      return flat(409, "E-OPS-032");
    case "limited":
      return {
        status: 429,
        body: { error: "rate_limited", code: "RATE_LIMITED", retry_after_sec: r.retry_after_sec ?? 60 },
      };
    default:
      return opsDown(WHERE, opsErrorWord(r.error));
  }
}

export function opsRecoveryFeature(d: OpsRecoveryDeps) {
  const textOf = (m: Mail, code?: string): RecoveryMail => {
    switch (m.kind) {
      case "code":
        if (!code) throw new Error("番号が無い");
        return codeMail(code, d.config.opsEmail);
      case "reset_self":
        return resetSelfMail(d.config.opsEmail);
      case "reset_admin":
        return resetAdminMail(m.person ?? "", m.workspace ?? "", d.config.opsEmail);
      case "refused":
        return refusedMail(d.config.opsEmail);
    }
  };
  /** 1 通ずつ送る。送れなかった宛先が 1 つでもあれば true（宛先は印だけをログに残す） */
  const sendAll = async (mails: readonly Mail[], code?: string): Promise<boolean> => {
    let failed = false;
    for (const m of mails) {
      try {
        if (!d.mailer) throw new Error("メールの送出先が無い");
        await d.mailer({ to: m.email, ...textOf(m, code) });
      } catch (e) {
        failed = true;
        console.error(
          `[ops] ${WHERE} のメール（${m.kind}）を送れなかった → ${mailTag(m.email)}: ${(e as Error)?.name}`,
        );
      }
    }
    return failed;
  };

  /** 関数を 1 回呼ぶ。code を渡したときだけ、同じ取引の中で送る（送れなければ戻す） */
  const run = async (
    a: HookArgs,
    status: number,
    sql: string,
    values: unknown[],
    code?: string,
  ): Promise<HookReply> => {
    if (!isUuid(a.id ?? "")) return opsInvalid([{ field: "id", message: "uuid の形" }]);
    let r: Answer | null;
    try {
      r = await opsTx(d.appPool, a.ctx, async (cl) => {
        const v = (await cl.query<{ v: Answer | null }>(sql, [a.id, ...values])).rows[0]?.v ?? null;
        if (code && v?.data && (await sendAll(v.mails ?? [], code))) throw new NotSent();
        return v;
      });
    } catch (e) {
      if (e instanceof NotSent) return opsDown(WHERE, "番号のメールを送れない");
      return opsDbReply(e, WHERE);
    }
    if (!r) return opsDown(WHERE, "empty");
    if (r.error !== undefined || !r.data) return refusal(r);
    const mail_failed = code ? false : await sendAll(r.mails ?? []);
    return { status, body: { data: { ...r.data, mail_failed } } };
  };

  const sendCode = (a: HookArgs): Promise<HookReply> => {
    const code = newCode();
    return run(
      a,
      201,
      "select app.ops_two_factor_help_code_send($1::uuid, $2) as v",
      [codeHash(a.id ?? "", code)],
      code,
    );
  };
  const checkCode = (a: HookArgs): Promise<HookReply> =>
    run(a, 200, "select app.ops_two_factor_help_code_check($1::uuid, $2) as v", [
      codeHash(a.id ?? "", String(a.input["code"] ?? "")),
    ]);
  const saveContact = async (a: HookArgs): Promise<HookReply> => {
    const v = await opsTyped(a, ["note"]);
    return run(a, 200, "select app.ops_two_factor_help_contact($1::uuid, $2::uuid, $3, $4) as v", [
      v["contact_id"],
      v["method"],
      v["note"],
    ]);
  };
  const reset = async (a: HookArgs): Promise<HookReply> =>
    run(a, 200, "select app.ops_two_factor_reset($1::uuid, $2) as v", [(await opsTyped(a, ["reason"]))["reason"]]);
  const refuse = async (a: HookArgs): Promise<HookReply> =>
    run(a, 200, "select app.ops_two_factor_help_refuse($1::uuid, $2) as v", [
      (await opsTyped(a, ["reason"]))["reason"],
    ]);

  const settings = async (a: HookArgs, sql: string, values: unknown[]): Promise<HookReply> => {
    try {
      const v = await opsTx(
        d.appPool,
        a.ctx,
        async (cl) => (await cl.query<{ v: Record<string, unknown> | null }>(sql, values)).rows[0]?.v ?? null,
      );
      return v ? { status: 200, body: { data: v } } : opsDown(WHERE, "empty");
    } catch (e) {
      return opsDbReply(e, WHERE);
    }
  };
  const readSettings = (a: HookArgs) => settings(a, "select app.ops_two_factor_help_settings() as v", []);
  const saveSettings = (a: HookArgs) =>
    settings(a, "select app.ops_two_factor_help_settings_set($1, $2) as v", [
      a.input["code_required"],
      a.input["contact_required"],
    ]);

  return { sendCode, checkCode, saveContact, reset, refuse, readSettings, saveSettings };
}
