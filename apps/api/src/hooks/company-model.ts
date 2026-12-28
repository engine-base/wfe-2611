// 会社モデル（K-2020）の契約の口。振る舞いの本体は apps/api/src/features/F10/company-model/。
//   ここは「作った口」の一覧（生成の試験と目録がこのフォルダを見る）。1 要求に withTenant は 1 つだけ
import type pg from "pg";
import type { Hook } from "../contract/deps.js";
import { createGetCompanyModel } from "../features/F10/company-model/read.js";
import { createSaveCompanyModelTemplate } from "../features/F10/company-model/save.js";
import { defineHooks } from "./registry.js";

export function companyModelHooks(appPool: pg.Pool): Record<string, Hook> {
  return {
    getCompanyModel: { before: createGetCompanyModel(appPool) },
    saveCompanyModelTemplate: { before: createSaveCompanyModelTemplate(appPool), noBody: true },
  };
}

export const register = defineHooks({
  name: "companyModelHooks",
  make: (d) => companyModelHooks(d.appPool),
  fuzz: "same",
});
