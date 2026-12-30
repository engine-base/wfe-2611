// 会社の設定の「DPA の雛形」（K-2063・getWorkspaceDpa・GET /api/v1/workspace/dpa・D-217）。読むだけ。
//   出すのは公開中の開示資料の版が持つ雛形だけ（運営が置いただけの物は出さない）。どの PDF かは DB の関数 app.workspace_dpa() が決め、会社から参照を受け取らない。
//   開けるのは会社の設定を読める人（getWorkspaceSettings と同じ決まり・関数の中で app.workspace_settings() を通る）。ほかは 42501 → 403。
//   雛形が無ければ dpa: null。URL を作れなければ 503（開けない行を出さない）。ログに名前・参照を出さない
import type pg from "pg";
import { withTenant } from "@kaname/db/context";
import type { ObjectStore } from "@kaname/storage";
import type { HookArgs, HookReply } from "../../../contract/deps.js";
import { dpaUrl } from "../../F12/ops-disclosure/dpa.js";
import { dbFailed, forbidden, pgCode } from "./settings.js";

interface Row {
  version: number;
  file_name: string;
  size: number;
  storage_ref: string;
  released_at: string;
}

export function createGetWorkspaceDpa(d: {
  appPool: pg.Pool;
  objects: Pick<ObjectStore, "signUrl">;
  baseUrl: string;
}): (a: HookArgs) => Promise<HookReply> {
  return async (a) => {
    let row: Row | null;
    try {
      row = await withTenant(
        d.appPool,
        a.ctx,
        async (cl) => (await cl.query<{ v: Row | null }>("select app.workspace_dpa() as v")).rows[0]?.v ?? null,
      );
    } catch (e) {
      // 関数を呼ぶ権限が外れた（aclcheck_error）は設定の誤りなので 503。読めない人だけ 403（ops/db.ts と同じ見分け）
      const routine = (e as { routine?: unknown } | null)?.routine;
      if (pgCode(e) === "42501" && routine !== "aclcheck_error") return forbidden();
      console.error(`[workspace] DPA の雛形を読めなかった（${pgCode(e) || "Error"}）`);
      return dbFailed();
    }
    if (!row) return { status: 200, body: { data: { dpa: null } } };
    const { storage_ref: ref, ...shown } = row;
    const url = await dpaUrl(d, a.ctx.userId, a.ctx.role, ref);
    return url ? { status: 200, body: { data: { dpa: { ...shown, ...url } } } } : dbFailed();
  };
}
