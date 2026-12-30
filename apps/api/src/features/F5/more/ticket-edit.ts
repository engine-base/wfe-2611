// 作業中に戻した後の「自分で直す」の口（K-2069・D-220.5・契約の口 editTicketArtifact・POST /api/v1/tickets/:id/artifacts/edit・体は { text, version }・関門 C2）。
//   承認待ちの間の editApproval（edit.ts）と同じ決まりで字と版を確かめる（空・空白だけ・版の形は 422。字は正規化の前の値を書いたとおりに残す）。
//   書くのは DB の関数 app.ticket_artifact_self_edit の 1 取引だけ（新しい版・AI の実行を人が引き取った形にする・やり取りの 1 行・証跡）。承認の行は触らない。
//   DB の答え：stale は 409・E-APR-020（今の版を載せる）・unchanged は 409・E-APR-021・not_now（承認待ち・完了・承認の後の実行）は 409・E-STP-002、
//   担当者でない・書けない・今のメンバーでないは 403、無い・見えない・成果物が無いは 404、例外は 503・E-PAGE-003（ログに字を出さない・取引ごと戻る）
import type pg from "pg";
import type { HookArgs, HookReply } from "../../../contract/deps.js";
import { fromCatalog } from "../approve-complete/errors.js";
import { editReplyOf, selfEditHook } from "./edit.js";

export const createTicketArtifactEdit = (pool: pg.Pool): ((a: HookArgs) => Promise<HookReply>) =>
  selfEditHook(pool, {
    sql: "select app.ticket_artifact_self_edit($1, $2, $3) as v",
    tag: "ticket-artifact-edit",
    refused: (r) =>
      r.error === "not_now" ? fromCatalog("E-STP-002", 409) : editReplyOf(r, "作業中の成果物を自分で直す"),
    data: ({ ticket_id, version, edited_at }) => ({ ticket_id, version, edited_at }),
  });
