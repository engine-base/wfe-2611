// createLedgerDef（POST /api/v1/ledger-defs・K-2018）：台帳を 1 つ足す。scope_id が null か無ければ会社の全部で使う台帳。
//   置く先が見えるか・書けるか・形・上限・同じ名前は DB の関数 app.ledger_def_create が確かめ、台帳・段階・項目・見え方・証跡を 1 つの取引で書く（関門 C2）
import type pg from "pg";
import type { HookArgs, HookReply } from "../../../contract/deps.js";
import { answerWith, callLedgerFn, createInput } from "./input.js";

export function createCreateLedgerDef(appPool: pg.Pool): (a: HookArgs) => Promise<HookReply> {
  return callLedgerFn(
    appPool,
    "台帳を足す",
    "select app.ledger_def_create($1, $2::jsonb) as v",
    (a) => {
      const p = createInput(a.input);
      return "patch" in p ? [p.scope, JSON.stringify(p.patch)] : p;
    },
    answerWith(201),
  );
}
