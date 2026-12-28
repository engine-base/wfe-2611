// タスクの「今日の分」の口（K-2017）で共にする「DB の関数を 1 つの取引で呼ぶ → 口の答えにする」部品。
//   関数の答えは { ok: true, … } か { error }。断りの言葉 → 状態と番号の表は口ごとに持つ（契約の断りと 1 対 1・ここにまとめない）。
//   断りの体は error と code だけ（どのチケットが駄目かを答えない）。例外（commit の例外も）は 503 E-PAGE-003（何も残らない）。
//   ログに題・案の文を出さない（口の名前と例外の種類だけ）
import type pg from "pg";
import { withTenant } from "@kaname/db/context";
import type { HookArgs, HookReply } from "../../../contract/deps.js";
import { invalidField, kindOf, unavailable } from "../../F9/settings/fn-reply.js";
import { isObj, type Checked } from "./input.js";

export type Row = Record<string, unknown>;
export type Before = (a: HookArgs) => Promise<HookReply>;
export interface TaskDayDeps {
  appPool: pg.Pool;
  now?: () => number;
}

/** ぶつかり（409）の体は error と code だけ */
export const refuse = (status: 409, code: string): HookReply => ({ status, body: { error: "conflict", code } });
export const gone = (): HookReply => ({ status: 404, body: { error: "not_found", code: "NOT_FOUND" } });
export const invalid = (c: Extract<Checked, { ok: false }>): HookReply => ({
  status: 422,
  body: { error: "validation_failed", code: "VALIDATION_ERROR", details: c.details },
});

/** 前処理：知らない欄を、欄の名前つきで断る（残りは契約の入口が確かめる） */
export function known(keys: readonly string[]): (raw: unknown) => { input: Row } | { reply: HookReply } {
  return (raw) => {
    if (!isObj(raw)) return { input: {} };
    const extra = Object.keys(raw).find((k) => !keys.includes(k));
    return extra === undefined ? { input: raw } : { reply: invalidField(extra) };
  };
}

export type Ask = (sql: string, params: readonly unknown[]) => Promise<Row>;

/** 会社の文脈の中の 1 つの取引で仕事をする。落ちたら 503 */
export async function inTenant(
  d: TaskDayDeps,
  a: HookArgs,
  where: string,
  work: (ask: Ask) => Promise<HookReply>,
): Promise<HookReply> {
  try {
    return await withTenant(d.appPool, a.ctx, (cl) =>
      work(async (sql, params) => {
        const v = (await cl.query<{ v: Row | null }>(sql, [...params])).rows[0]?.v;
        if (!v) throw new Error("関数の答えが無い");
        return v;
      }),
    );
  } catch (e) {
    console.error(`[task-day] ${where}できなかった（${kindOf(e)}）`);
    return unavailable();
  }
}
