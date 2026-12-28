// ChatGPT をサーバーの側で動かす係（K-1952・Kaname の中のチケット DEV-7・2026-12-28 決める人）。
//   言う口（say.ts）がサーバーの仕事（bridge_jobs.runner = 'server'）を作った後、答えを返した後にここが走る：
//     仕事と会話の字を取る（app.ai_talk_take）→ 預けた token を読む（関門 C8）→ 期限が近ければ取り直す → 答えを作る口を呼ぶ（関門 C1）→
//     答えか止まった訳を書いて仕事を終える（app.ai_talk_finish）。
//   token はログにも止まった訳にも入れない。止まった訳は人にそのまま見せる文だけ。
//   client ID・答えを作る口の設定が無い環境では、止まった訳を書いて終える（壊さない）
import type pg from "pg";
import type { ActionGateway } from "@kaname/actions";
import type { SiwcConfig } from "@kaname/config";
import type { TenantContext } from "@kaname/db/context";
import type { SecretsGateway } from "@kaname/secrets";
import { discover, refresh, respond, type TalkTurn } from "../../F10/me/ai-link-oidc.js";
import { AI_LINK_PROVIDER, AI_LINK_SECRET_KIND } from "../../F10/me/ai-link.js";

export interface AiTalkDeps {
  appPool: pg.Pool;
  secrets: SecretsGateway;
  actions: ActionGateway;
  siwc: SiwcConfig | null;
}

export const WHY = {
  notReady: "この環境では、ChatGPT はまだ会話で使えません",
  unlinked: "ChatGPT との連携が切れています。「AI との連携」でつなぎ直してから、もう一度送ってください",
  refused: "ChatGPT が断りました。ChatGPT のプランと使える量を確かめてから、もう一度送ってください",
  down: "ChatGPT に届きませんでした。少し待ってから、もう一度送ってください",
} as const;

const JST_MS = 9 * 60 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;
/** 本人の ChatGPT の枠を使い切って止まった訳（K-2042）。戻る時刻（日本時間）は値が在る時だけ。今日でなければ日付も付ける */
export function quotaWhy(resetsAt: number | null, nowMs: number): string {
  const head = "ChatGPT の枠を使い切ったので止まりました";
  if (resetsAt === null) return head;
  const at = new Date(resetsAt * 1000 + JST_MS);
  const now = new Date(nowMs + JST_MS);
  const day =
    Math.floor(at.getTime() / DAY_MS) === Math.floor(now.getTime() / DAY_MS)
      ? ""
      : `${at.getUTCMonth() + 1}/${at.getUTCDate()} `;
  return `${head}。${day}${at.getUTCHours()}:${String(at.getUTCMinutes()).padStart(2, "0")} に戻ります`;
}

/** 期限のこれだけ前から、先に取り直す */
const REFRESH_BEFORE_MS = 60_000;

interface Stored {
  access_token: string;
  refresh_token: string | null;
  token_type: string;
  expires_at: string | null;
}
const kindOf = (e: unknown): string => {
  const x = e as { code?: unknown; name?: unknown } | null;
  return typeof x?.code === "string" ? x.code : typeof x?.name === "string" ? x.name : "Error";
};
const parseStored = (plain: string): Stored | null => {
  try {
    const v = JSON.parse(plain) as Record<string, unknown>;
    if (typeof v["access_token"] !== "string" || !v["access_token"]) return null;
    return {
      access_token: v["access_token"],
      refresh_token: typeof v["refresh_token"] === "string" && v["refresh_token"] ? v["refresh_token"] : null,
      token_type: typeof v["token_type"] === "string" ? v["token_type"] : "Bearer",
      expires_at: typeof v["expires_at"] === "string" ? v["expires_at"] : null,
    };
  } catch {
    return null;
  }
};
const turnsOf = (v: unknown): TalkTurn[] =>
  Array.isArray(v)
    ? v.flatMap((m) => {
        const r = m as { role?: unknown; text?: unknown };
        return (r.role === "user" || r.role === "assistant") && typeof r.text === "string" && r.text.trim() !== ""
          ? [{ role: r.role, text: r.text } as TalkTurn]
          : [];
      })
    : [];

/** token を取り直して預け直す。新しい token（取り直せた）・"unlinked"（連携が切れている）・"down"（届かない） */
async function renew(
  d: AiTalkDeps,
  ctx: TenantContext,
  siwc: SiwcConfig,
  ref: string,
  old: Stored,
  nowMs: number,
): Promise<{ token: string; ref: string } | "unlinked" | "down"> {
  if (!old.refresh_token) return "unlinked";
  const found = await discover(d.actions, ctx, siwc);
  if (found.kind !== "ok") return "down";
  const got = await refresh(d.actions, ctx, siwc, found.endpoints, old.refresh_token);
  if (got.kind === "rejected") return "unlinked";
  if (got.kind !== "ok") return "down";
  const next: Stored = {
    access_token: got.accessToken,
    refresh_token: got.refreshToken ?? old.refresh_token,
    token_type: got.tokenType,
    expires_at: got.expiresIn === null ? null : new Date(nowMs + got.expiresIn * 1000).toISOString(),
  };
  const stored = await d.secrets.store(ctx, AI_LINK_SECRET_KIND, JSON.stringify(next));
  if (stored.status !== "done" || typeof stored.value === "string") return "down";
  const newRef = stored.value.ref;
  const swapped = await d.appPool.query<{ v: boolean }>("select app.ai_link_swap_ref($1, $2, $3, $4) as v", [
    ctx.userId,
    AI_LINK_PROVIDER,
    ref,
    newRef,
  ]);
  if (swapped.rows[0]?.v !== true) {
    // 連携の行が替わっていた（外した・つなぎ直した）：今預けた分を残さない
    await d.secrets.revoke(ctx, newRef);
    return "unlinked";
  }
  await d.secrets.revoke(ctx, ref);
  return { token: next.access_token, ref: newRef };
}

/** 仕事を 1 つ最後まで動かす。投げない（失敗は止まった訳として会話に書く） */
export async function runServerTalk(
  d: AiTalkDeps,
  ctx: TenantContext,
  jobId: string,
  nowMs = Date.now(),
): Promise<void> {
  const finish = async (text: string | null, why: string | null): Promise<void> => {
    await d.appPool.query("select app.ai_talk_finish($1, $2, $3, $4)", [ctx.userId, jobId, text, why]);
  };
  try {
    const taken = await d.appPool.query<{ v: { secret_ref?: string; messages?: unknown; stop?: boolean } | null }>(
      "select app.ai_talk_take($1, $2) as v",
      [ctx.userId, jobId],
    );
    const t = taken.rows[0]?.v;
    if (!t || !t.secret_ref) return finish(null, WHY.unlinked);
    if (t.stop) return finish(null, null);
    const siwc = d.siwc;
    if (!siwc || !siwc.apiBase || !siwc.model) return finish(null, WHY.notReady);
    const turns = turnsOf(t.messages);
    if (!turns.length) return finish(null, WHY.down);

    const plain = await d.secrets.resolve(t.secret_ref, { ...ctx, caller: "executor" });
    const stored = plain.status === "done" ? parseStored(plain.value) : null;
    if (!stored) return finish(null, WHY.unlinked);

    let token = stored.access_token;
    let ref = t.secret_ref;
    let renewed = false;
    const expMs = stored.expires_at ? Date.parse(stored.expires_at) : NaN;
    if (Number.isFinite(expMs) && expMs - nowMs < REFRESH_BEFORE_MS) {
      const r = await renew(d, ctx, siwc, ref, stored, nowMs);
      if (r === "unlinked") return finish(null, WHY.unlinked);
      if (r === "down") return finish(null, WHY.down);
      token = r.token;
      ref = r.ref;
      renewed = true;
    }
    let out = await respond(d.actions, ctx, siwc, token, turns);
    if (out.kind === "unauthorized" && !renewed) {
      const r = await renew(d, ctx, siwc, ref, stored, nowMs);
      if (r === "unlinked") return finish(null, WHY.unlinked);
      if (r === "down") return finish(null, WHY.down);
      out = await respond(d.actions, ctx, siwc, r.token, turns);
    }
    if (out.kind === "ok") return finish(out.text, null);
    if (out.kind === "unauthorized") return finish(null, WHY.unlinked);
    if (out.kind === "quota") return finish(null, quotaWhy(out.resetsAt, nowMs));
    if (out.kind === "rejected") return finish(null, WHY.refused);
    return finish(null, WHY.down);
  } catch (e) {
    console.error(`[ai-talk] 仕事の途中で例外：止めた（${kindOf(e)}）`);
    try {
      await finish(null, WHY.down);
    } catch (e2) {
      console.error(`[ai-talk] 止まった訳を書けなかった（${kindOf(e2)}）`);
    }
  }
}
