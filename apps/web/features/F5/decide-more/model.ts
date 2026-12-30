// 承認待ちに足す 2 つの種類（上位の承認・判断を仰がれた）の値の形（K-2070 の下絵。本体にはまだつながない）。口は呼ばない
export type DecideKind = "upper" | "asked";
/** 札の並び。artifact・handover は今の承認待ちの種類（features/F5/queue-tools） */
export type DecideFilter = "all" | "artifact" | "handover" | DecideKind;

export const FILTERS: readonly { key: DecideFilter; label: string }[] = [
  { key: "all", label: "すべて" },
  { key: "artifact", label: "AI の成果物" },
  { key: "handover", label: "渡された" },
  { key: "upper", label: "上位の承認" },
  { key: "asked", label: "判断を仰がれた" },
];
export const labelOf = (f: DecideFilter): string => FILTERS.find((x) => x.key === f)?.label ?? "すべて";

/** 承認待ちの 1 行 */
export interface DecideRow {
  /** チケットの id（題名を押した時の行き先 /tickets/<id>） */
  id: string;
  kind: DecideKind;
  number: string;
  title: string;
  /** 題名の下の 1 行（上に回った理由・聞かれている問い） */
  sub: string;
  from: string;
  /** 誰からが AI か（丸の字が「AI」になる） */
  fromAi: boolean;
  check?: string;
  due: string;
  /** 期限の区切りの名前（今日・7 日以内） */
  group: string;
  /** その場で認められるか（取り消せない物は中身を見てから） */
  inline: boolean;
}

/** 上位の承認の 1 件 */
export interface UpperCase {
  number: string;
  title: string;
  /** なぜ上位へ回ったか（どの決まりに当たったか） */
  why: string;
  /** 担当者と、担当者が承認した時刻 */
  assignee: string;
  okAt: string;
  /** 上位の人 */
  upper: string;
  /** 認めると行われること */
  effect: string;
  /** 認めると取り消せないか */
  irreversible: boolean;
}

export interface AskOption {
  id: string;
  label: string;
}
/** AI が人に仰いだ判断の 1 件 */
export interface Ask {
  number: string;
  title: string;
  question: string;
  /** AI が集めた参考（1 行ずつ） */
  refs: readonly string[];
  options: readonly AskOption[];
  /** 聞いた AI（高本のAI）と、聞かれた人 */
  asker: string;
  answerer: string;
}

export interface DataField {
  key: string;
  label: string;
  value: string;
}
/** 成果物の版 1 つと、その項目 */
export interface DataVersion {
  version: number;
  by: string;
  at: string;
  fields: readonly DataField[];
}
