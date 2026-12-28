// ナレッジのアップロードの上げ終わり（POST /api/uploads/knowledge/:token/done・契約の口の外・K-2034）。順と守りは uploads/done-core.ts。
//   照らす：大きすぎ 413 E-KNW-130・空か求めた大きさと違う 400 E-KNW-132・実行形式の頭 415 E-KNW-131。
//   受ける（1 つの取引）：印を取る → 空の下書きのページを作る（題名＝拡張子を外した名前）→ 資料の行・PC の仕事・証跡。答えの id はページの id
import { BLOCKED_MAGIC } from "../../F11/portal/attachment-check.js";
import type { Peeked, UploadKind } from "../../../uploads/done-core.js";
import { createDraftPage } from "../knowledge/page-create.js";
import { refusal } from "./refuse.js";

interface KnowledgePeeked extends Peeked {
  /** 今その会社に効く 1 つの大きさの上限 */
  max_bytes: number;
}
interface Taken {
  id: string;
  scope_id: string;
  is_personal: boolean;
  folder_id: string | null;
  name: string;
}
const TITLE_MAX = 200;

/** ファイルの名前 → ページの題名（最後の拡張子を外す・外して空なら名前のまま・200 字まで） */
export function titleOf(name: string): string {
  const t = name.replace(/\.[^.\s]{1,10}$/, "").trim() || name.trim();
  return [...t].slice(0, TITLE_MAX).join("");
}

export const knowledgeUploadKind: UploadKind<KnowledgePeeked> = {
  path: "knowledge",
  log: "knowledge-upload",
  peekSql: "select app.knowledge_upload_peek($1) as v",
  reject: (p, body) => {
    if (body.byteLength > Number(p.max_bytes)) return { status: 413, body: refusal("E-KNW-130") };
    if (body.byteLength === 0 || body.byteLength !== Number(p.size)) return { status: 400, body: refusal("E-KNW-132") };
    const exe = BLOCKED_MAGIC.some((m) => body.byteLength >= m.length && m.every((b, i) => body[i] === b));
    return exe ? { status: 415, body: refusal("E-KNW-131") } : null;
  },
  accept: async (cl, hash, p, ref, size) => {
    const t = (await cl.query<{ v: Taken | null }>("select app.knowledge_upload_take($1) as v", [hash])).rows[0]?.v;
    if (!t || t.id !== p.id) return null;
    const page = await createDraftPage(
      cl,
      { scopeId: t.scope_id, isPersonal: t.is_personal },
      { folderId: t.folder_id, title: titleOf(t.name), desc: "" },
    );
    const ok = (
      await cl.query<{ ok: boolean }>("select app.knowledge_upload_done($1, $2, $3, $4) as ok", [
        t.id,
        page.id,
        ref,
        size,
      ])
    ).rows[0]?.ok;
    if (ok !== true) throw new Error("取った印を記録できない"); // 作ったページごと取引を戻す
    return page.id;
  },
};
