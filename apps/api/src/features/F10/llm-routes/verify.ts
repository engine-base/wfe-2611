// 会社の API キーを預ける前に、提供者に 1 回だけ確かめる（K-2024・関門 C1・D-083.3）。
//   呼ぶのは台帳 llm_providers の確かめ先（使えるモデルの一覧を読む口・費用が掛からない）に GET を 1 回。答えの体は読まず、状態コードだけを返す。
//   2xx → ok／401・403 → rejected（提供者が断った）／ほか（届かない・投げた・ほかの状態コード・関門が止めた）→ unreachable。
//   キーの値は関門の証跡に残らない（証跡に残るのは宛先だけ）。宛先を許すかは DB の関数 app.llm_verify_host_ok（生きた提供者の確かめ先の host だけ）
import type pg from "pg";
import type { ActionGateway } from "@kaname/actions";
import type { TenantContext } from "@kaname/db/context";

export type VerifyResult = "ok" | "rejected" | "unreachable";
export interface VerifySpec {
  url: string;
  header: string;
  prefix: string;
  extra: Record<string, string>;
}
export type VerifyKey = (ctx: TenantContext, v: VerifySpec, apiKey: string) => Promise<VerifyResult>;

export const LLM_KEY_VERIFY = "llm.key_verify";

const textOf = (v: unknown): string => (typeof v === "string" ? v : "");
const extraOf = (v: unknown): Record<string, string> =>
  typeof v === "object" && v !== null && !Array.isArray(v)
    ? Object.fromEntries(Object.entries(v).filter((x): x is [string, string] => typeof x[1] === "string"))
    : {};

/** 確かめの行為を関門 C1 に登録する。返すのは状態コードだけ */
export function registerLlmKeyVerify(gateway: ActionGateway): void {
  gateway.register<number>(LLM_KEY_VERIFY, async (input, tools) => {
    const url = textOf(input["url"]);
    const header = textOf(input["header"]);
    if (!url.startsWith("https://") || !header) throw new Error("確かめ先の形が違う");
    const res = await tools.fetch(url, {
      method: "GET",
      headers: { [header]: textOf(input["prefix"]) + textOf(input["api_key"]), ...extraOf(input["extra"]) },
      signal: tools.signal,
      redirect: "error",
    });
    return res.status;
  });
}

/** 関門 C1 を通して確かめる。関門が止めた・投げた時も unreachable（訳にキーの値を入れない） */
export function gatewayVerify(gateway: ActionGateway): VerifyKey {
  return async (ctx, v, apiKey) => {
    try {
      const out = await gateway.executeAction<number>(
        {
          actionRef: LLM_KEY_VERIFY,
          input: { url: v.url, header: v.header, prefix: v.prefix, extra: v.extra, api_key: apiKey },
          destination: new URL(v.url).host,
        },
        ctx,
      );
      if (out.status !== "done" || typeof out.output !== "number") return "unreachable";
      if (out.output >= 200 && out.output < 300) return "ok";
      return out.output === 401 || out.output === 403 ? "rejected" : "unreachable";
    } catch {
      return "unreachable";
    }
  };
}

/** 関門 C1 の宛先の判定に足す分：確かめの行為で、宛先が台帳の生きた提供者の確かめ先の host の時だけ通す（読めなければ通さない） */
export function llmVerifyDestinationAllowed(
  pool: pg.Pool,
): (r: { actionRef: string; destination?: string }) => Promise<boolean> {
  return async (r) => {
    if (r.actionRef !== LLM_KEY_VERIFY || !r.destination) return false;
    try {
      const q = await pool.query<{ v: boolean }>("select app.llm_verify_host_ok($1) as v", [r.destination]);
      return q.rows[0]?.v === true;
    } catch {
      console.error("[llm-routes] 確かめ先の許しを読めなかった");
      return false;
    }
  };
}
