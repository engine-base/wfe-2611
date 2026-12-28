// 台帳の形の口（K-2018）の答えの型。形を組むのは DB の関数（packages/db/migrations/20261228100000_ledger_def_shape.sql）で、口は写すだけ。
//   種類（type）・役の印（role）・上限は表の行で決まるので、ここに一覧も数も書かない（meta で渡す）

/** 段階（鍵ちょうど 5） */
export interface LedgerStage {
  id: string;
  name: string;
  color_key: string;
  done: boolean;
  position: number;
}

/** 項目（鍵ちょうど 8）。key は 1 件の data の鍵で、足した後は変わらない */
export interface LedgerField {
  id: string;
  key: string;
  name: string;
  type: string;
  required: boolean;
  options: string[] | null;
  role: string | null;
  position: number;
}

/** 要約の 1 つ（鍵ちょうど 5）。計算するのは台帳の画面（K-2019）で、ここは形を持つだけ */
export interface LedgerSummaryPart {
  label: string;
  calc: "count" | "sum";
  field_id: string | null;
  stage_ids: string[];
  month_field_id: string | null;
}

/** 足した項目を過去の分まで埋める頼み（鍵ちょうど 6） */
export interface LedgerFill {
  id: string;
  ledger_id: string;
  field_id: string;
  status: "waiting" | "done";
  total: number;
  filled: number;
}

/** 本人が頼んだ頼みの一覧の 1 行（鍵ちょうど 8） */
export interface LedgerFillTask extends LedgerFill {
  ledger_name: string;
  field: Pick<LedgerField, "id" | "key" | "name" | "type" | "options">;
}

/** 台帳の 1 つ（鍵ちょうど 12）。group が null＝会社の全部で使う台帳 */
export interface LedgerDef {
  id: string;
  name: string;
  version: number;
  group: { id: string; name: string; color: string } | null;
  count: number;
  can_edit: boolean;
  stages: LedgerStage[];
  fields: LedgerField[];
  layouts: string[];
  list_columns: string[];
  summary: LedgerSummaryPart[];
  fills: LedgerFill[];
}

/** 画面と道具が使う値（鍵ちょうど 4） */
export interface LedgerMeta {
  can_manage: boolean;
  ai: { name: string; stopped: boolean } | null;
  field_types: { key: string; label: string; has_options: boolean }[];
  limits: Record<"ledgers" | "stages" | "fields" | "options" | "name_chars" | "option_chars" | "summary_parts", number>;
}

/** DB の関数 app.ledger_def_board の答えの中身 */
export interface LedgerBoard extends LedgerMeta {
  ledgers: LedgerDef[];
}
