// はじめの設定の会話で資料を置く中身（POST /api/auth-ext/agent/attachments・K-2066・関門 C4）。
//   決まりは契約の口（startAttachmentUpload と上げ終わり）と同じ：空 → 断る拡張子 → 中身の頭が実行形式 → 1 つの大きさ → 会社の合計。断りの番号と形も同じ（refuse.ts）。
//   置く前に 1 回、行を作る時に会社の錠の中でもう 1 回見る（同時に置いた 2 つが両方とも残りに収まる、を作らない）。行を作れなければ、置いた物を消す。
//   置いた物は「まだ付けていない物」。会話に送らなければ、期限の後に片付けが消す。ログに名前・参照を出さない
import type pg from "pg";
import type { TenantContext } from "@kaname/db/context";
import type { ObjectStore } from "@kaname/storage";
import type { HookReply } from "../contract/deps.js";
import { afterReply } from "../features/F1/password-reset/after-reply.js";
import { isExecutable } from "../features/F4/attachments/done.js";
import { down, kindOf, refuse } from "../features/F4/attachments/refuse.js";
import { sweepAttachments } from "../features/F4/attachments/sweep.js";
import { blockedName } from "../features/F9/knowledge-upload/rules.js";

interface Deps {
  appPool: pg.Pool;
  objects: Pick<ObjectStore, "put" | "delete">;
}
interface Answer {
  error?: "too_large" | "total";
  max_bytes?: number;
}
type Room = Answer & { blocked_extensions?: string[] };
type Made = Answer & { id?: string };

const refusalOf = (v: Answer): HookReply | null =>
  v.error === "too_large" ? refuse("too_large", { max_bytes: v.max_bytes }) : v.error ? refuse("total") : null;

async function discard(d: Deps, ctx: TenantContext, ref: string): Promise<void> {
  try {
    const x = await d.objects.delete(ctx, ref);
    if (x.status !== "done") console.error(`[attachments] 行を作れなかった物を置き場から消せなかった（${x.status}）`);
  } catch (e) {
    console.error(`[attachments] 行を作れなかった物を置き場から消せなかった（${kindOf(e)}）`);
  }
}

/** 資料を 1 つ置く。null は、人の行が無い（呼ぶ側が 401 にする） */
export async function putAgentAttachment(
  d: Deps,
  ctx: TenantContext,
  f: File,
  name: string,
): Promise<HookReply | null> {
  if (f.size === 0) return refuse("empty");
  let room: Room | null | undefined;
  try {
    room = (
      await d.appPool.query<{ v: Room | null }>("select app.agent_attachment_room($1, $2::bigint) as v", [
        ctx.userId,
        f.size,
      ])
    ).rows[0]?.v;
  } catch (e) {
    return down("置く前に決まりを読む", e);
  }
  if (!room) return null;
  if (blockedName(name, room.blocked_extensions ?? [])) return refuse("blocked");
  const no = refusalOf(room);
  if (no) return no;
  const body = new Uint8Array(await f.arrayBuffer());
  if (isExecutable(body)) return refuse("blocked");

  const mime = f.type || "application/octet-stream";
  const put = await d.objects.put(ctx, body, { contentType: mime });
  if (put.status !== "done")
    return put.status === "denied"
      ? { status: 413, body: { error: "e-lim-002", code: "E-LIM-002", message: put.reason } }
      : {
          status: 502,
          body: {
            error: "e-chat-002",
            code: "E-CHAT-002",
            message:
              "資料を置けませんでした（保存先が応答しません）。付けた一覧に残っているので、もう一度送ってください",
          },
        };
  const { ref, size } = put.value;
  let made: Made | null | undefined;
  try {
    made = (
      await d.appPool.query<{ v: Made | null }>("select app.agent_attachment_put($1, $2, $3, $4, $5::bigint) as v", [
        ctx.userId,
        ref,
        name,
        mime,
        size,
      ])
    ).rows[0]?.v;
  } catch (e) {
    await discard(d, ctx, ref);
    return down("置いた物の行を作る", e);
  }
  if (!made?.id) {
    await discard(d, ctx, ref);
    return made ? refusalOf(made) : null;
  }
  afterReply(sweepAttachments(d, ctx));
  return { status: 201, body: { data: { id: made.id, name, mime, size } } };
}
