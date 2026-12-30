// ファイルを付ける（K-2066・D-218）の契約の口 5 本。本体は apps/api/src/features/F4/attachments/。
//   付けるのは前からの口（やり取り・会話・チケットを作る・本文）の attachment_ids。上げ終わりの受け口（契約の口の外）は uploads/route.ts
import type { Hook } from "../contract/deps.js";
import { createGetAttachmentFile } from "../features/F4/attachments/file.js";
import { createRemoveTicketAttachment } from "../features/F4/attachments/remove.js";
import { createGetAttachmentRules } from "../features/F4/attachments/rules.js";
import { startAttachmentUploadHook } from "../features/F4/attachments/start.js";
import { defineHooks, type HookDeps } from "./registry.js";

export function attachmentHooks(d: HookDeps): Record<string, Hook> {
  const deps = { appPool: d.appPool, objects: d.objects, baseUrl: d.config.baseUrl };
  return {
    startAttachmentUpload: { ...startAttachmentUploadHook(deps) },
    getAttachmentRules: { before: createGetAttachmentRules(d.appPool) },
    getAttachmentFile: { before: createGetAttachmentFile(deps, "member") },
    getPortalAttachmentFile: { before: createGetAttachmentFile(deps, "guest") },
    removeTicketAttachment: { before: createRemoveTicketAttachment(d.appPool) },
  };
}

// fuzz の的も同じ：的の HookDeps.objects は外に出さないメモリの置き場
export const register = defineHooks({
  name: "attachmentHooks",
  make: (d) => attachmentHooks(d),
  fuzz: "same",
});
