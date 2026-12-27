// 会話を動かす AI（提供元）を選ぶ口の部品（K-1949・D-083・D-123.1）。画面の口（/api/auth-ext/agent/*）が使う。
//   判定は DB の関数（security definer）の中：本人の会話か・もう仕事が在るか・その PC で使えるか
import type pg from "pg";

export const PROVIDERS = ["claude", "codex"] as const;
export type Provider = (typeof PROVIDERS)[number];
export type ProviderSet = "ok" | "invalid" | "not_found" | "locked" | "not_ready";

/** 選んだ AI がその PC でまだ使えない（連携していない・古い Bridge） */
export const PROVIDER_NOT_READY = {
  status: 409,
  code: "PROVIDER_NOT_READY",
  message: "この PC では、選んだ AI がまだ使えません。設定で連携してから、もう一度選んでください",
} as const;
/** もう仕事が在る会話の AI は替えられない（続きの記録が AI ごとの物のため） */
export const PROVIDER_LOCKED = {
  status: 409,
  code: "PROVIDER_LOCKED",
  message: "この会話は、途中で AI を替えられません。新しい会話で選んでください",
} as const;

/** 送られた値を読む：送っていない・null は undefined（今までどおり）／知らない値は false（422）／知っている値はその値 */
export function providerIn(v: unknown): Provider | undefined | false {
  if (v === undefined || v === null) return undefined;
  return (PROVIDERS as readonly unknown[]).includes(v) ? (v as Provider) : false;
}

const one = async <T>(pool: pg.Pool, sql: string, args: unknown[]): Promise<T | null> =>
  ((await pool.query(sql, args)).rows[0] as T | undefined) ?? null;

/** その人の PC で、その AI が使えるか */
export async function providerReady(pool: pg.Pool, member: string, provider: Provider): Promise<boolean> {
  return (
    (await one<{ v: boolean }>(pool, "select app.agent_provider_ready($1, $2) as v", [member, provider]))?.v === true
  );
}

/** 会話の AI を決める。答えは DB の関数の字のまま（知らない字は not_found に倒す） */
export async function setConversationProvider(
  pool: pg.Pool,
  member: string,
  conv: string,
  provider: Provider,
): Promise<ProviderSet> {
  const v = (
    await one<{ v: string | null }>(pool, "select app.agent_conversation_provider($1, $2, $3) as v", [
      member,
      conv,
      provider,
    ])
  )?.v;
  return v === "ok" || v === "invalid" || v === "locked" || v === "not_ready" ? v : "not_found";
}

/** 送り直しで分かれた会話に、元の会話の AI を写す（仕事がまだ無いときだけ） */
export async function inheritProvider(pool: pg.Pool, member: string, conv: string): Promise<void> {
  await pool.query("select app.agent_conversation_inherit_provider($1, $2)", [member, conv]);
}
