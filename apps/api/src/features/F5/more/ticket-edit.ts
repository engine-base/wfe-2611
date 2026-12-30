// 作業中に戻した後の「自分で直す」の口（K-2069・D-220.5・契約の口 editTicketArtifact・POST /api/v1/tickets/:id/artifacts/edit・体は { text, version }・関門 C2）。
//   承認待ちの間の editApproval（edit.ts）と同じ決まりで字と版を確かめる（空・空白だけ・版の形は 422。字は正規化の前の値を書いたとおりに残す）。
//   書くのは DB の関数 app.ticket_artifact_self_edit の 1 取引だけ（新しい版・AI の実行を人が引き取った形にする・やり取りの 1 行・証跡）。承認の行は触らない。
//   DB の答え：stale は 409・E-APR-020（今の版を載せる）・unchanged は 409・E-APR-021・not_now（承認待ち・完了・承認の後の実行）は 409・E-STP-002、
//   担当者でない・書けない・今のメンバーでないは 403、無い・見えない・成果物が無いは 404、例外は 503・E-PAGE-003（ログに字を出さない・取引ごと戻る）
import type pg from "pg";
import { withTenant } from "@kaname/db/context";
import type { HookArgs, HookReply } from "../../../contract/deps.js";
import { fromCatalog, invalid, replyOf } from "../approve-complete/errors.js";
import { rawBody } from "../delegate/bridge.js";
import { parseEdit } from "./edit.js";

type Edited = {
  error?: string;
  current_version?: number;
  ticket_id?: string;
  version?: number;
  edited_at?: string;
};

function refused(r: Edited): HookReply {
  if (r.error === "stale") {
    const base = fromCatalog("E-APR-020", 409);
    return { ...base, body: { ...(base.body as Record<string, unknown>), current_version: r.current_version ?? null } };
  }
  if (r.error === "unchanged") return fromCatalog("E-APR-021", 409);
  if (r.error === "not_now") return fromCatalog("E-STP-002", 409);
  if (r.error === "text_empty") return invalid("text", "直した成果物の字が空です");
  return replyOf(r, "作業中の成果物を自分で直す");
}

export function createTicketArtifactEdit(pool: pg.Pool): (a: HookArgs) => Promise<HookReply> {
  return async (a) => {
    const p = parseEdit(a.input, await rawBody(a));
    if ("reply" in p) return p.reply;
    let r: Edited | undefined;
    try {
      r = await withTenant(
        pool,
        a.ctx,
        async (cl) =>
          (
            await cl.query<{ v: Edited }>("select app.ticket_artifact_self_edit($1, $2, $3) as v", [
              a.id,
              p.text,
              p.version,
            ])
          ).rows[0]?.v,
      );
    } catch (e) {
      console.error(`[ticket-artifact-edit] 自分で直す：止める側に倒した（${(e as Error)?.name ?? "Error"}）`);
      return fromCatalog("E-PAGE-003", 503);
    }
    if (!r) return fromCatalog("E-PAGE-003", 503);
    if (r.error !== undefined) return refused(r);
    const { ticket_id, version, edited_at } = r;
    return { status: 201, body: { data: { ticket_id, version, edited_at } } };
  };
}
