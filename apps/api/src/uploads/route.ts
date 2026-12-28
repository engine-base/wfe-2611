// 上げる先の受け口を 1 つに束ねる（K-950・K-2034）。server.ts が /api/uploads に差す。
//   POST /<種類>/:token/done＝上げ終わり（種類は下の並び）・PUT /local＝外の置き場が無いとき（開発・試験・CI）だけのローカルの上げ先。
//   順と守りは done-core.ts。種類を足す時は、下の並びに 1 行足す
import { Hono } from "hono";
import type { HookDeps } from "../hooks/registry.js";
import { inquiryUploadKind } from "../features/F12/inquiries/upload-route.js";
import { knowledgeUploadKind } from "../features/F9/knowledge-upload/done.js";
import { localPut, uploadDone, type UploadDeps } from "./done-core.js";

export function uploadRoute(deps: Pick<HookDeps, "appPool" | "objects">): Hono {
  const d: UploadDeps = { appPool: deps.appPool, objects: deps.objects };
  const app = new Hono();
  app.post(`/${inquiryUploadKind.path}/:token/done`, (c) => uploadDone(d, inquiryUploadKind, c));
  app.post(`/${knowledgeUploadKind.path}/:token/done`, (c) => uploadDone(d, knowledgeUploadKind, c));
  if (!d.objects.hasExternalPut()) app.put("/local", (c) => localPut(d, c));
  return app;
}
