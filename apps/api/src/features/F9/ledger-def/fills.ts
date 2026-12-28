// 足した項目を過去の分まで埋める頼みの口（K-2018）。
//   listLedgerFills（GET /api/v1/ledger-defs/fills）：本人が頼んだ、まだ済んでいない頼み。
//   reportLedgerFill（POST /api/v1/ledger-defs/fills/:id）：埋めた値を届ける。空の 1 件にだけ書く（人が入れた値は上書きしない）。
//   値の形・その台帳の 1 件か・済んだ頼みかは DB の関数 app.ledger_fill_report が確かめ、値・頼み・証跡を 1 つの取引で書く（関門 C2）
import type pg from "pg";
import type { HookArgs, HookReply } from "../../../contract/deps.js";
import { invalidField } from "../settings/fn-reply.js";
import { answerWith, callLedgerFn, isUuid, reportInput } from "./input.js";

type Fn = (a: HookArgs) => Promise<HookReply>;

export function createListLedgerFills(appPool: pg.Pool): Fn {
  return callLedgerFn(appPool, "埋める頼みを読む", "select app.ledger_fill_mine() as v", () => [], answerWith(200));
}

export function createReportLedgerFill(appPool: pg.Pool): Fn {
  return callLedgerFn(
    appPool,
    "埋めた値を届ける",
    "select app.ledger_fill_report($1, $2::jsonb, $3) as v",
    (a) => {
      if (!isUuid(a.id)) return invalidField("id");
      const p = reportInput(a.input);
      return "values" in p ? [a.id, JSON.stringify(p.values), p.done] : p;
    },
    answerWith(200),
  );
}
