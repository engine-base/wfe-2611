// 印を出す日数を変える口（K-1957）：updateWorkspaceSignals（PATCH /api/v1/workspace/signals・D-125.97「日数は会社が決める」）。
//   入口（op.ts）が先に確かめる：ログイン（401）・権限（管理者の束・403）・上限・体の形（strict・422）。口の中の順：
//   ⓪ 前処理（input）：送る欄が 1 つも無い・1〜90 の整数でない値は 422・VALIDATION_ERROR（契約の anyOf・minimum・maximum と同じ形）
//   ① 1 つの取引（app.workspace_signals_set）で、会社ごとの錠 → 管理者か → 違う欄だけ書く → 変わったら記録 workspace.signals_changed。
//      管理者でない → 403／DB が落ちた → 503・E-PAGE-003（何も残らない）
//   ② 200 { data: { due_soon_days, stuck_hold_days, stuck_reply_days } }（今の 3 つの値。同じ値への変更も 200・記録は書かない）
import type pg from "pg";
import { withTenant } from "@kaname/db/context";
import type { Row } from "@kaname/db/repository";
import type { HookArgs, HookReply } from "../../../contract/deps.js";
import { dbFailed, forbidden, pgCode } from "./settings.js";

/** 変えられる 3 つの欄 */
export const SIGNAL_KEYS = ["due_soon_days", "stuck_hold_days", "stuck_reply_days"] as const;
export type SignalKey = (typeof SIGNAL_KEYS)[number];
export type Signals = Record<SignalKey, number>;
const DAYS_MIN = 1;
const DAYS_MAX = 90;
const DAYS_MESSAGE = `${DAYS_MIN}〜${DAYS_MAX} の整数`;

const invalid = (details: { field: string; message: string }[]): HookReply => ({
  status: 422,
  body: { error: "validation_failed", code: "VALIDATION_ERROR", details },
});
const has = (o: object, k: string): boolean => Object.prototype.hasOwnProperty.call(o, k);
const isDays = (v: unknown): boolean => typeof v === "number" && Number.isInteger(v) && v >= DAYS_MIN && v <= DAYS_MAX;

/** 口の前処理：1 つ以上・1〜90 の整数だけ。知らない欄は入口が続けて契約の形（strict）で断る */
export function checkSignalsInput(raw: unknown): { input: Row } | { reply: HookReply } {
  if (raw === null || typeof raw !== "object" || Array.isArray(raw)) return { input: raw as Row };
  const body = raw as Record<string, unknown>;
  const sent = SIGNAL_KEYS.filter((k) => has(body, k));
  if (sent.length === 0)
    return { reply: invalid([{ field: "body", message: `${SIGNAL_KEYS.join("・")} のどれかを送ってください` }]) };
  const bad = sent.filter((k) => !isDays(body[k]));
  if (bad.length > 0) return { reply: invalid(bad.map((field) => ({ field, message: DAYS_MESSAGE }))) };
  return { input: body as Row };
}

export function createUpdateWorkspaceSignals(d: { appPool: pg.Pool }) {
  return async (a: HookArgs): Promise<HookReply> => {
    const change = Object.fromEntries(SIGNAL_KEYS.filter((k) => has(a.input, k)).map((k) => [k, a.input[k]]));
    try {
      const v = await withTenant(d.appPool, a.ctx, async (cl) => {
        const r = await cl.query<{ v: Signals }>("select app.workspace_signals_set($1::jsonb) as v", [
          JSON.stringify(change),
        ]);
        return r.rows[0]!.v;
      });
      return { status: 200, body: { data: v } };
    } catch (e) {
      const code = pgCode(e);
      if (code === "42501") return forbidden();
      if (code === "22023") return invalid([{ field: "body", message: DAYS_MESSAGE }]);
      console.error(`[workspace-signals] 日数を変える取引が落ちた（${code || "Error"}）`);
      return dbFailed();
    }
  };
}
