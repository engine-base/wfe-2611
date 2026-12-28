// updateLedgerDef（PATCH /api/v1/ledger-defs/:id・K-2018）：今の形の全部（段階・項目）を渡して保存する。渡さなかった行は消える。
//   見える → 書ける → 版 → 行の id と形 → 上限 → 名前 の順に DB の関数 app.ledger_def_save が確かめ、
//   段階・項目・見え方・要約・1 件の stage_id と data・埋める頼み・版・証跡を 1 つの取引で書く（関門 C2）
import type pg from "pg";
import type { HookArgs, HookReply } from "../../../contract/deps.js";
import { invalidField } from "../settings/fn-reply.js";
import { answerWith, callLedgerFn, isUuid, saveInput } from "./input.js";

export function createSaveLedgerDef(appPool: pg.Pool): (a: HookArgs) => Promise<HookReply> {
  return callLedgerFn(
    appPool,
    "台帳の形を保存",
    "select app.ledger_def_save($1, $2, $3::jsonb) as v",
    (a) => {
      if (!isUuid(a.id)) return invalidField("id");
      const p = saveInput(a.input);
      return "patch" in p ? [a.id, p.version, JSON.stringify(p.patch)] : p;
    },
    answerWith(200),
  );
}
