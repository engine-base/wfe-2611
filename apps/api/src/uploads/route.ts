// 上げる先の受け口を 1 つに束ねる（K-950・K-2034・K-2066）。server.ts が /api/uploads に差す。
//   POST /<種類>/:token/done＝上げ終わり（種類は下の並び）・PUT /local＝上げ先（presignPut の URL）の受け口。体は Kaname の口が受けて置き場に置く（K-2063）。
//   順と守りは done-core.ts。種類を足す時は、下の並びに 1 行足す
import { Hono } from "hono";
import type { HookDeps } from "../hooks/registry.js";
import { attachmentUploadKind } from "../features/F4/attachments/done.js";
import { inquiryUploadKind } from "../features/F12/inquiries/upload-route.js";
import { knowledgeUploadKind } from "../features/F9/knowledge-upload/done.js";
import { localPut, uploadDone, type UploadDeps } from "./done-core.js";

export function uploadRoute(deps: Pick<HookDeps, "appPool" | "objects">): Hono {
  const d: UploadDeps = { appPool: deps.appPool, objects: deps.objects };
  const app = new Hono();
  app.post(`/${inquiryUploadKind.path}/:token/done`, (c) => uploadDone(d, inquiryUploadKind, c));
  app.post(`/${knowledgeUploadKind.path}/:token/done`, (c) => uploadDone(d, knowledgeUploadKind, c));
  app.post(`/${attachmentUploadKind.path}/:token/done`, (c) => uploadDone(d, attachmentUploadKind, c));
  app.put("/local", (c) => localPut(d, c));
  return app;
}
