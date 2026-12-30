// 要らなくなった物を置き場から消す（K-2066）：消した物・付けないまま期限の過ぎた物・上げ途中で終わった物。上げ先を求めた時に、その会社の分を少しずつ、答えの後に消す。
//   ついでに、日数を過ぎた確かめ中の CSV の取り込みの中身（題名・担当者の名前）も空にする（K-2067）。
//   置き場から消してから行に印を付ける（途中で落ちても次の回に消し直せる）。同じ実体を指す行（複製）が残っている物は DB の関数が出さない
import type pg from "pg";
import type { ObjectStore } from "@kaname/storage";
import type { TenantContext } from "@kaname/db/context";
import { callNow } from "../../F3/embedding/query.js";
import { kindOf } from "./refuse.js";

/** 1 回で消す数（答えの後の短い仕事に収める） */
const ONE_SWEEP = 20;
interface Stale {
  id: string;
  ref: string;
}

/** 放ったままの取り込みの中身を空にする（日数は表の値）。落ちても、ファイルの片付けは続ける */
async function sweepImports(appPool: pg.Pool, ctx: TenantContext): Promise<void> {
  try {
    await callNow(appPool, ctx, "select app.ticket_imports_sweep() as v", []);
  } catch (e) {
    console.error(`[attachments] 取り込みの片付けが止まった（${kindOf(e)}）`);
  }
}

export async function sweepAttachments(
  d: { appPool: pg.Pool; objects: Pick<ObjectStore, "delete"> },
  ctx: TenantContext,
): Promise<void> {
  await sweepImports(d.appPool, ctx);
  try {
    const rows = await callNow<Stale[] | null>(
      d.appPool,
      ctx,
      "select jsonb_agg(jsonb_build_object('id', s.id, 'ref', s.ref)) as v from app.attachments_stale($1) s",
      [ONE_SWEEP],
    );
    const gone: string[] = [];
    for (const r of rows ?? []) {
      const x = await d.objects.delete(ctx, r.ref);
      if (x.status === "done") gone.push(r.id);
      else console.error(`[attachments] 要らない物を置き場から消せなかった（${r.id}・${x.status}）`);
    }
    if (gone.length) await callNow(d.appPool, ctx, "select app.attachments_swept($1::uuid[]) as v", [gone]);
  } catch (e) {
    console.error(`[attachments] 片付けが途中で止まった（${kindOf(e)}）`);
  }
}
