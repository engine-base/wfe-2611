// 葉 K-2066「ファイルを付ける」の口が、共有の試験 ../k144-contract.test.ts に足す分（置き方は README.md・K-378）。
//   道の :id と :attachment_id（uuid の形でなければ 422）だけ。置き場は使わない（知らない id は 404 で止まる）
import type { HookDeps } from "../../../../src/hooks/registry.js";
import type { K144Leaf } from "./_base.js";

export const leaf: K144Leaf = {
  setup: async (f) => {
    const { attachmentHooks } = await import("../../../../src/hooks/attachments.js");
    const unused = () => Promise.reject(new Error("この試験は置き場を使わない"));
    const deps = {
      appPool: f.pool,
      objects: { presignPut: unused, signUrl: unused, delete: unused },
      config: { baseUrl: "http://api.k144.test" },
    };
    Object.assign(f.hooks, attachmentHooks(deps as unknown as HookDeps));
  },
  UUID_PARAM_CASES: [
    ["K144-API-20661", "getAttachmentFile", "path", "id"], // K-2066
    ["K144-API-20662", "getPortalAttachmentFile", "path", "id"], // K-2066
    ["K144-API-20663", "removeTicketAttachment", "path", "id"], // K-2066
    ["K144-API-20664", "removeTicketAttachment", "path", "attachment_id"], // K-2066
  ],
};
