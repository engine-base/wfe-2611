// 付いたファイルを開く口（K-2066・D-218）：社内の人 getAttachmentFile・ゲスト getPortalAttachmentFile。
//   見えるかは DB の関数が決める（付いた先のチケット・書き込み・会話が見える人だけ。まだ付けていない物は上げた本人だけ。ゲストは見せた後の書き込みの物だけ）。
//   見えない・無い・消した物はどれも同じ 404。期限つき URL は置き場の関門 C4 が出し、証跡も関門が残す。答えにもログにも置き場の参照を出さない
import type pg from "pg";
import { withTenant } from "@kaname/db/context";
import { filesUrl, type ObjectStore } from "@kaname/storage";
import type { HookArgs, HookReply } from "../../../contract/deps.js";
import { FILE_URL_TTL_SEC } from "../../F5/delegate/job-file.js";
import { down, notFound } from "./refuse.js";

interface FileRow {
  storage_ref: string;
  name: string;
  mime: string;
}
const OPEN_SQL = {
  member: "select app.attachment_open($1::uuid) as v",
  guest: "select app.portal_attachment_open($1::uuid) as v",
} as const;

export function createGetAttachmentFile(
  d: { appPool: pg.Pool; objects: Pick<ObjectStore, "signUrl">; baseUrl: string },
  who: keyof typeof OPEN_SQL,
): (a: HookArgs) => Promise<HookReply> {
  return async (a) => {
    try {
      const row = await withTenant(
        d.appPool,
        a.ctx,
        async (cl) => (await cl.query<{ v: FileRow | null }>(OPEN_SQL[who], [a.id])).rows[0]?.v ?? null,
      );
      if (!row) return notFound();
      const s = await d.objects.signUrl(a.ctx, row.storage_ref, FILE_URL_TTL_SEC);
      if (s.status !== "done") return down("開く URL を作る", s.status);
      return {
        status: 200,
        body: {
          data: {
            url: filesUrl(d.baseUrl, s.value.url),
            expires_at: s.value.expiresAt.toISOString(),
            name: row.name,
            mime: row.mime,
          },
        },
      };
    } catch (e) {
      return down("開く", e);
    }
  };
}
