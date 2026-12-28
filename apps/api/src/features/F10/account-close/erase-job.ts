// 退会：取り消せる日数を過ぎた会社を消す仕事（K-2027・関門 C2・C4・C8）。
//   runDueClosures：app.account_close_claim（取りかかる・行を erasing に）→ 1 社ずつ、app.account_close_refs の参照で
//     置き場の実体を消す（ObjectStore.delete・もう無いは通す）→ 預かり先の秘密を消す（SecretsGateway.revoke）
//     → app.account_close_erase（DB の 1 取引：残す表のほかを消す・消した証明・行を erased・記録）。
//   どこかで落ちた会社は failed（step つき）で次の会社へ進む。行は erasing のまま残り、設定 retry_minutes の分がたった次の回がやり直す。
//   1 回に消す会社の数は、渡さなければ設定 batch_limit（ここに数を書かない）。時間で起こす台はまだ無い（決める人への問い）。
//   ログは場所・step・例外の種類だけ（会社の名前・参照の字を出さない）
import type { TenantContext } from "@kaname/db/context";
import type { HookDeps } from "../../../hooks/registry.js";

export interface ClosureRun {
  event_id: string;
  tenant_id: string;
  result: "erased" | "failed";
  step?: "objects" | "secrets" | "db";
}
type Step = NonNullable<ClosureRun["step"]>;
type Deps = Pick<HookDeps, "appPool" | "objects" | "secrets">;

interface Claimed {
  event_id: string;
  tenant_id: string;
  requested_by: string | null;
}
interface Ref {
  kind: string;
  ref: string;
}

const kindOf = (e: unknown): string => {
  const x = e as { code?: unknown; name?: unknown } | null;
  return typeof x?.code === "string" ? x.code : typeof x?.name === "string" ? x.name : "Error";
};

/** どの段で落ちたかを持つ例外 */
class StepError extends Error {
  constructor(
    readonly step: Step,
    override readonly cause: unknown,
  ) {
    super(step);
  }
}
const at = async <T>(step: Step, job: () => Promise<T>): Promise<T> => {
  try {
    return await job();
  } catch (e) {
    throw new StepError(step, e);
  }
};

async function eraseOne(d: Deps, c: Claimed): Promise<void> {
  // 申し込んだ人がもう居ない時は、会社の id を人の欄に入れる（関門は会社の境だけを見る）
  const ctx: TenantContext = {
    tenantId: c.tenant_id,
    userId: c.requested_by ?? c.tenant_id,
    role: "member",
    stepUpAt: null,
  };
  const refs = await at(
    "db",
    async () => (await d.appPool.query<Ref>("select kind, ref from app.account_close_refs($1)", [c.event_id])).rows,
  );
  for (const r of refs.filter((x) => x.kind === "object")) {
    const out = await at("objects", () => d.objects.delete(ctx, r.ref));
    // もう無い（value が偽）は通す。置き場が「できなかった」と答えた時だけ止める
    if (out.status !== "done") throw new StepError("objects", new Error(out.status));
  }
  for (const r of refs.filter((x) => x.kind === "secret")) await at("secrets", () => d.secrets.revoke(ctx, r.ref));
  const done = await at(
    "db",
    async () =>
      (await d.appPool.query<{ v: { ok?: boolean } }>("select app.account_close_erase($1) as v", [c.event_id])).rows[0]
        ?.v,
  );
  if (done?.ok !== true) throw new StepError("db", new Error("not erasing"));
}

export async function runDueClosures(d: Deps, o: { limit?: number } = {}): Promise<ClosureRun[]> {
  const claimed = (
    await d.appPool.query<Claimed>("select event_id, tenant_id, requested_by from app.account_close_claim($1)", [
      o.limit ?? null,
    ])
  ).rows;
  const out: ClosureRun[] = [];
  for (const c of claimed) {
    try {
      await eraseOne(d, c);
      out.push({ event_id: c.event_id, tenant_id: c.tenant_id, result: "erased" });
    } catch (e) {
      const step: Step = e instanceof StepError ? e.step : "db";
      console.error(
        `[workspace-closure] 消す仕事が ${step} で落ちた（${kindOf(e instanceof StepError ? e.cause : e)}）`,
      );
      out.push({ event_id: c.event_id, tenant_id: c.tenant_id, result: "failed", step });
    }
  }
  return out;
}
