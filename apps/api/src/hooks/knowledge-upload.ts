// ナレッジのアップロード（K-2034・画面 knowledge・行為 A114）の契約の口 3 本。本体は apps/api/src/features/F9/knowledge-upload/。
//   上げ終わりの受け口（契約の口の外）は server.ts が /api/uploads に差す（uploads/route.ts）
import type { Hook } from "../contract/deps.js";
import { createSubmitKnowledgeUploadResult } from "../features/F9/knowledge-upload/result.js";
import { createGetKnowledgeUploadRules } from "../features/F9/knowledge-upload/rules.js";
import { uploadKnowledgeFileHook } from "../features/F9/knowledge-upload/start.js";
import { defineHooks, type HookDeps } from "./registry.js";

export function knowledgeUploadHooks(d: HookDeps): Record<string, Hook> {
  return {
    getKnowledgeUploadRules: { before: createGetKnowledgeUploadRules(d.appPool) },
    uploadKnowledgeFile: {
      ...uploadKnowledgeFileHook({ appPool: d.appPool, objects: d.objects, baseUrl: d.config.baseUrl }),
    },
    submitKnowledgeUploadResult: {
      before: createSubmitKnowledgeUploadResult({ appPool: d.appPool, objects: d.objects }),
    },
  };
}

// fuzz の的も同じ：的の HookDeps.objects は外に出さないメモリの置き場
export const register = defineHooks({
  name: "knowledgeUploadHooks",
  make: (d) => knowledgeUploadHooks(d),
  fuzz: "same",
});
