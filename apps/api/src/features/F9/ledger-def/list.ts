// listLedgerDefs（GET /api/v1/ledger-defs・K-2018）：見える台帳の全部と、画面と道具が使う値（書けるか・自分のAI・種類・上限）を 1 回で読む。
//   DB の関数 app.ledger_def_board を 1 回呼ぶだけ（台帳ごとに問い合わせない）。答え 200 { data: LedgerDef[], meta: LedgerMeta }
import type pg from "pg";
import type { HookArgs, HookReply } from "../../../contract/deps.js";
import { forbidden, unavailable } from "../settings/fn-reply.js";
import { callLedgerFn } from "./input.js";
import type { LedgerBoard } from "./shape.js";

export function createListLedgerDefs(appPool: pg.Pool): (a: HookArgs) => Promise<HookReply> {
  return callLedgerFn(
    appPool,
    "台帳の形を読む",
    "select app.ledger_def_board() as v",
    () => [],
    (v) => {
      if (!v) return unavailable();
      // 今のメンバーでない（外された・止められた）人
      if (!("data" in v)) return forbidden();
      const { ledgers, ...meta } = v.data as LedgerBoard;
      return { status: 200, body: { data: ledgers, meta } };
    },
  );
}
