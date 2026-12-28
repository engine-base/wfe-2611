// K-1960 自分の AI の使った量を読む（契約の口 getMyUsage・GET /api/v1/me/usage・D-104.16・D-128.55）。
//   入口（op.ts）が先に確かめる：上限（1 分に 120 回・人ごと）・ログイン・同意し直しの止め。本人だけの口で役を見ない。
//   元は Bridge が届ける窓（five_hour・week）のいちばん新しい値（DB の関数 app.my_usage・アカウント全体）。
//   percent は 0 以上の整数（utilization × 100 を丸める。枠を超えた報告は 100 を超えてよい）。
//   戻る時刻（resets_at）を過ぎた窓は、枠が戻っているので percent 0・resets_at null で返す（古い値を「いま」と言わない）。
//   画面の箱は five_hour と week（5 時間の枠・週の枠・D-197.1）。month（今月）は箱にしない。
//   month（今月）と by_workspace（ワークスペースごとの内訳）は元の値がまだ無い：percent null・空の並びで返す（作った数を返さない）。
//   notify_at_percent は本人の設定（K-1959・行が無ければ 80・null＝知らせない）。on_exhausted は今の決まった動き（使い切ったら戻るまで待つ）で、変える口はまだ無い。
// K-1959 PC と使った量の設定を変える（updateMyUsage・PATCH /api/v1/me/usage）。体は notify_at_percent（1〜100 の整数か null）と primary_device_id（自分の PC の id か null）。
//   どちらか 1 つ以上。持ち主は DB の関数 app.pc_settings_set が account_members で確かめる（PC はアカウントの物・D-128.137）。自分の PC でなければ 404 で何も変えない。
//   DB の失敗は 503・E-PAGE-003
import type pg from "pg";
import { isUuid } from "@kaname/contracts";
import { withTenant } from "@kaname/db/context";
import { kanameError } from "@kaname/errors";
import type { HookArgs, HookReply } from "../../../contract/deps.js";

export interface MyUsageDeps {
  appPool: pg.Pool;
  /** 今の時刻（試験が差し替える）。無ければ Date.now */
  now?: () => number;
}
export interface UsageWindow {
  percent: number | null;
  resets_at: string | null;
  observed_at: string | null;
}
export interface MyUsage {
  five_hour: UsageWindow;
  week: UsageWindow;
  month: UsageWindow;
  by_workspace: never[];
  notify_at_percent: number | null;
  on_exhausted: "wait";
}

const EMPTY: UsageWindow = Object.freeze({ percent: null, resets_at: null, observed_at: null });

const kindOf = (e: unknown): string => {
  const x = e as { code?: unknown; name?: unknown } | null;
  return typeof x?.code === "string" ? x.code : typeof x?.name === "string" ? x.name : "Error";
};
const isoOf = (v: unknown): string | null => {
  if (typeof v !== "string" && !(v instanceof Date)) return null;
  const t = new Date(v).getTime();
  return Number.isNaN(t) ? null : new Date(t).toISOString();
};

/** DB の 1 つの窓（{ utilization, resets_at, observed_at }）→ 口の形。読めない値は空の窓 */
export function windowOf(raw: unknown, nowMs: number): UsageWindow {
  if (raw === null || typeof raw !== "object") return EMPTY;
  const r = raw as Record<string, unknown>;
  const u = typeof r["utilization"] === "number" ? r["utilization"] : Number(r["utilization"]);
  if (!Number.isFinite(u) || u < 0) return EMPTY;
  const resets = isoOf(r["resets_at"]);
  const observed = isoOf(r["observed_at"]);
  // 戻る時刻を過ぎた：枠は戻っている
  if (resets !== null && Date.parse(resets) <= nowMs) return { percent: 0, resets_at: null, observed_at: observed };
  return { percent: Math.round(u * 100), resets_at: resets, observed_at: observed };
}

const invalid = (field: string, message: string): HookReply => ({
  status: 422,
  body: { error: "validation_failed", code: "VALIDATION_ERROR", details: [{ field, message }] },
});

/** 変える欄（送られた物だけ）。1 つも無い・割合が 1〜100 の整数でも null でもないなら 422。id の形（uuid）は入口の契約が先に見る */
export function settingsChangeOf(
  input: Record<string, unknown>,
): { change: Record<string, number | string | null> } | { reply: HookReply } {
  const n = input["notify_at_percent"];
  const p = input["primary_device_id"];
  if (n === undefined && p === undefined)
    return { reply: invalid("body", "notify_at_percent か primary_device_id を送ってください") };
  if (n !== undefined && n !== null && !(typeof n === "number" && Number.isInteger(n) && n >= 1 && n <= 100))
    return { reply: invalid("notify_at_percent", "1〜100 の整数か、知らせないなら null にしてください") };
  if (p !== undefined && p !== null && !(typeof p === "string" && isUuid(p)))
    return { reply: invalid("primary_device_id", "PC の id か、選ばないなら null にしてください") };
  return {
    change: {
      ...(n === undefined ? {} : { notify_at_percent: n as number | null }),
      ...(p === undefined ? {} : { primary_device_id: p as string | null }),
    },
  };
}

export function myUsageFeature(d: MyUsageDeps) {
  const read = async (a: HookArgs): Promise<HookReply> => {
    try {
      const v = await withTenant(d.appPool, a.ctx, async (cl) => {
        const r = await cl.query<{ v: Record<string, unknown> | null; n: number | null }>(
          "select app.my_usage() as v, app.pc_notify_at(app.user_id()) as n",
        );
        return { windows: r.rows[0]?.v ?? {}, notifyAt: r.rows[0]?.n ?? null };
      });
      const nowMs = (d.now ?? Date.now)();
      const data: MyUsage = {
        five_hour: windowOf(v.windows["five_hour"], nowMs),
        week: windowOf(v.windows["week"], nowMs),
        month: EMPTY,
        by_workspace: [],
        notify_at_percent: v.notifyAt,
        on_exhausted: "wait",
      };
      return { status: 200, body: { data } };
    } catch (e) {
      console.error(`[usage] 使った量を読めなかった（${kindOf(e)}）`);
      return { status: 503, body: kanameError("E-PAGE-003").toJSON() };
    }
  };
  const update = async (a: HookArgs): Promise<HookReply> => {
    const c = settingsChangeOf(a.input);
    if ("reply" in c) return c.reply;
    let v: { error?: unknown; notify_at_percent?: unknown; primary_device_id?: unknown } | null;
    try {
      const r = await d.appPool.query<{ v: typeof v }>("select app.pc_settings_set($1, $2::jsonb) as v", [
        a.ctx.userId,
        JSON.stringify(c.change),
      ]);
      v = r.rows[0]?.v ?? null;
    } catch (e) {
      console.error(`[usage] 設定を書けなかった（${kindOf(e)}）`);
      return { status: 503, body: kanameError("E-PAGE-003").toJSON() };
    }
    if (!v || v.error !== undefined) return { status: 404, body: { error: "not_found", code: "NOT_FOUND" } };
    return {
      status: 200,
      body: {
        data: { notify_at_percent: v.notify_at_percent ?? null, primary_device_id: v.primary_device_id ?? null },
      },
    };
  };
  return { read, update };
}
