// DPA の雛形（PDF）の口 4 本（K-2063・D-217）の契約の口。
//   運営の側（startOpsDpaUpload・placeOpsDpaTemplate・getOpsDpaFile）は features/F12/ops-disclosure/dpa.ts、
//   会社の側（getWorkspaceDpa）は features/F10/workspace/dpa.ts。ops の印・入力の形・上限は契約の入口が先に見る
import type { Hook } from "../contract/deps.js";
import { createGetWorkspaceDpa } from "../features/F10/workspace/dpa.js";
import {
  createGetOpsDpaFile,
  createPlaceOpsDpaTemplate,
  startOpsDpaUploadHook,
} from "../features/F12/ops-disclosure/dpa.js";
import { defineHooks, type HookDeps } from "./registry.js";

export function dpaTemplateHooks(d: HookDeps): Record<string, Hook> {
  const deps = { appPool: d.appPool, objects: d.objects, baseUrl: d.config?.baseUrl ?? "" };
  return {
    startOpsDpaUpload: { ...startOpsDpaUploadHook(deps), contractAtEntry: true },
    placeOpsDpaTemplate: { before: createPlaceOpsDpaTemplate(deps), contractAtEntry: true },
    getOpsDpaFile: { before: createGetOpsDpaFile(deps) },
    getWorkspaceDpa: { before: createGetWorkspaceDpa(deps) },
  };
}

// fuzz の的も同じ：的の HookDeps.objects は外に出さないメモリの置き場
export const register = defineHooks({ name: "dpaTemplateHooks", make: (d) => dpaTemplateHooks(d), fuzz: "same" });
