// 残りの 4 つの下絵（K-2070）の見本の値。日付は物語の今日（11/02）に固定する（本物のデータにはつながない）
import type { Ask, DataVersion, DecideRow, UpperCase } from "@/features/F5/decide-more/model";
import type { SampleTicket } from "./render-decide-frame";

export const JD204: SampleTicket = {
  number: "JD-204",
  title: "京蟻 追加開発の見積を出す",
  assignee: "佐藤 花子",
  start: "10/30（金）",
  due: "11/02（月）",
  body: "京蟻様から、管理画面の追加開発の見積を頼まれています。\n前回と同じ単価で見積を作り、PDF にして担当の方へメールで送ってください。",
};
export const KR040: SampleTicket = {
  number: "KR-040",
  title: "新しい印刷会社に名刺を頼む",
  assignee: "佐藤 花子",
  start: "11/01（日）",
  due: "11/04（水）",
  body: "新しく入る 2 人分の名刺を、紹介された印刷会社に頼みます。",
};
export const JD207: SampleTicket = {
  number: "JD-207",
  title: "京蟻 保守契約の見積を作る",
  assignee: "高本 聖斗",
  start: "11/01（日）",
  due: "11/05（木）",
  body: "京蟻様の保守契約の見積を作ります。\nログを 1 年残してほしいと頼まれています。",
};
export const EG128: SampleTicket = {
  number: "EG-128",
  title: "セイコー様へ 11 月分の請求書を送る",
  assignee: "高本 聖斗",
  start: "10/30（金）",
  due: "11/01（日）",
  body: "11 月分の請求書を作り、PDF にして山田様へメールで送ってください。",
};

export const UPPER: Readonly<Record<string, { ticket: SampleTicket; c: UpperCase; artifact: string }>> = {
  "jd-204": {
    ticket: JD204,
    c: {
      number: JD204.number,
      title: JD204.title,
      why: "見積が 100 万円を超えた（ワークスペースの決まり）",
      assignee: "佐藤",
      okAt: "11/02 10:12",
      upper: "高本",
      effect: "認めると、見積を京蟻様へメールで送ります",
      irreversible: true,
    },
    artifact: "見積書 No.2026-1102\n京蟻株式会社 御中\n管理画面の追加開発 1,660,000 円\n合計（税込）1,826,000 円",
  },
  "kr-040": {
    ticket: KR040,
    c: {
      number: KR040.number,
      title: KR040.title,
      why: "はじめての相手への依頼（ワークスペースの決まり）",
      assignee: "佐藤",
      okAt: "11/02 09:40",
      upper: "高本",
      effect: "認めると、注文の下書きを保存します",
      irreversible: false,
    },
    artifact: "名刺の注文\n2 人分・各 100 枚\n合計（税込）6,600 円",
  },
};
export const ASK_ID = "jd-207";
export const ASK: Ask = {
  number: JD207.number,
  title: JD207.title,
  question: "保守の範囲に、ログを 1 年残す作業を入れますか",
  refs: [
    "京蟻様のメール（11/01）：「ログを 1 年残してほしい」",
    "前の契約（JD-150）：ログを残す作業は別の見積にした",
    "入れた時の費用：月 5,000 円増える",
  ],
  options: [
    { id: "in", label: "入れる（月 5,000 円を足す）" },
    { id: "out", label: "入れない（別の見積にする）" },
  ],
  asker: "高本のAI",
  answerer: "高本",
};

const upperRow = (id: string, due: string, group: string, check: string): DecideRow | null => {
  const u = UPPER[id];
  if (!u) return null;
  return {
    id,
    kind: "upper",
    number: u.c.number,
    title: u.c.title,
    sub: `上に回った理由：${u.c.why}`,
    from: u.c.assignee,
    fromAi: false,
    check,
    due,
    group,
    inline: !u.c.irreversible,
  };
};
export const UPPER_ROWS: readonly DecideRow[] = [
  upperRow("jd-204", "11/02（今日）", "今日", "3 ／ 3 済み"),
  upperRow("kr-040", "11/04", "7 日以内", "2 ／ 2 済み"),
].filter((r) => r !== null);
export const ASKED_ROWS: readonly DecideRow[] = [
  {
    id: ASK_ID,
    kind: "asked",
    number: ASK.number,
    title: ASK.title,
    sub: `聞かれていること：${ASK.question}`,
    from: ASK.asker,
    fromAi: true,
    due: "11/05",
    group: "7 日以内",
    inline: true,
  },
];

const field = (key: string, label: string, value: string) => ({ key, label, value });
const invoice = (extra: string, tax: string, total: string) => [
  field("to", "宛先", "セイコー株式会社 経理部 山田様"),
  field("no", "請求書の番号", "2026-1101"),
  field("base", "システム保守（11 月分）", "1,500,000 円"),
  field("extra", "追加対応", extra),
  field("tax", "消費税 10%", tax),
  field("total", "合計（税込）", total),
  field("pay", "お支払期日", "2026/12/31"),
];
export const DATA_VERSIONS: readonly DataVersion[] = [
  {
    version: 1,
    by: "高本のAI が作成",
    at: "11/01 09:10",
    fields: invoice("2 回 60,000 円", "156,000 円", "1,716,000 円"),
  },
  {
    version: 2,
    by: "高本が直した",
    at: "11/02 10:48",
    fields: invoice("1 回 30,000 円", "153,000 円", "1,683,000 円"),
  },
];
export const TEXT_ONLY: readonly DataVersion[] = [{ version: 1, by: "高本のAI が作成", at: "11/01 09:10", fields: [] }];
export const invoiceText =
  "請求書 No.2026-1101\nセイコー株式会社 経理部 山田様\nシステム保守（11 月分）1,500,000 円 ／ 追加対応 1 回 30,000 円\n合計（税込）1,683,000 円";
