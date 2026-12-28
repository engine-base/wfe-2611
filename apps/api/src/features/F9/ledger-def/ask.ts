// askLedgerDefManager（POST /api/v1/ledger-defs/ask・K-2018）：台帳の形を変えられる人（本人を除く）の鈴に、頼みを 1 行ずつ書く。
//   宛先と同じ日の押し直しは DB の関数 app.ledger_def_ask が決める。答え 200 { data: { asked } }・宛先が居なければ 409 E-LDG-004
import type pg from "pg";
import type { HookArgs, HookReply } from "../../../contract/deps.js";
import { invalidField } from "../settings/fn-reply.js";
import { answerWith, callLedgerFn } from "./input.js";

export function createAskLedgerDefManager(appPool: pg.Pool): (a: HookArgs) => Promise<HookReply> {
  return callLedgerFn(
    appPool,
    "マネージャーに頼む",
    "select app.ledger_def_ask() as v",
    (a) => {
      const extra = Object.keys(a.input)[0];
      return extra === undefined ? [] : invalidField(extra);
    },
    answerWith(200),
  );
}
