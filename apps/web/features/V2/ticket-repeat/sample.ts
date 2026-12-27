// チケット（くり返し）の仮の値（K-2007）。顧客 ENGINE BASE・見ている人は 高本・今日は 12/27（日）
//   くり返すチケットの番号は EG-128（詳細の頭の番号は本番の部品 PageTop が持つ見本の番号で、それに合わせた）
import type { RepeatCreateData, RepeatDetailData, TicketRepeatViewProps, TicketRowData } from "./views";

const HERE = "/dev/mock/v2/v2-ticket-repeat";
const AI_NAME = "高本のAI";

const ROWS: readonly TicketRowData[] = [
  {
    id: "t-128",
    number: "EG-128",
    title: "発注ナビの新着を台帳に入れる",
    kind: "タスク",
    stage: "未着手",
    assignee: "高本",
    due: "12/28",
    repeat: "毎朝 6:00",
    skill: "台帳に入れる",
    href: `${HERE}?state=detail`,
  },
  {
    id: "t-152",
    number: "EG-152",
    title: "あおば商店 請求書の作成",
    kind: "タスク",
    stage: "承認待ち",
    assignee: "高本",
    due: "12/27",
  },
  {
    id: "t-131",
    number: "KR-031",
    title: "入金を照合して台帳に書く",
    kind: "タスク",
    stage: "作業中",
    assignee: "田中",
    due: "12/28",
    repeat: "毎週 月曜 9:00",
    skill: "台帳に入れる",
  },
  {
    id: "t-119",
    number: "EG-119",
    title: "問い合わせ（山田様）に一次返信する",
    kind: "課題",
    stage: "作業中",
    assignee: "佐藤",
    due: "12/29",
  },
  {
    id: "t-140",
    number: "KR-040",
    title: "納品が済んだ案件の請求書を作る",
    kind: "タスク",
    stage: "未着手",
    assignee: "田中",
    due: "12/31",
    repeat: "毎月 末日 17:00",
    skill: "請求書を作る",
  },
  {
    id: "t-150",
    number: "JD-150",
    title: "京蟻 保守運用（年間）",
    kind: "タスク",
    stage: "作業中",
    assignee: "高本",
    due: "1/15",
  },
  {
    id: "t-097",
    number: "EG-097",
    title: "セイコー様 保守契約の見積",
    kind: "タスク",
    stage: "完了",
    assignee: "佐藤",
    due: "12/20",
  },
];

const DETAIL: RepeatDetailData = {
  title: "発注ナビの新着を台帳に入れる",
  today: "2026-12-27",
  due: "2026-12-28",
  start: "2026-12-28",
  repeat: "毎朝 6:00",
  run: `${AI_NAME} がスキル「台帳に入れる」で`,
  next: "明日 12/28（月）6:00",
  sections: [
    { key: "goal", label: "目的", text: "発注ナビに出た新着の案件を、毎朝 6:00 に台帳「案件」に入れる" },
    {
      key: "done",
      label: "完了の条件",
      text: "その日の新着が、台帳「案件」に 1 件ずつ入っている\n条件に合わない案件は入れず、理由をやり取りに残している",
    },
  ],
  runs: [
    {
      id: "r-1227",
      title: "12/27（日）6:00 ・ 新着 3 件を台帳に入れた",
      note: `${AI_NAME} ・ スキル「台帳に入れる」・ 完了`,
    },
    {
      id: "r-1226",
      title: "12/26（土）6:00 ・ 新着 0 件（入れる物なし）",
      note: `${AI_NAME} ・ スキル「台帳に入れる」・ 完了`,
    },
    {
      id: "r-1225",
      title: "12/25（金）6:00 ・ 新着 5 件を台帳に入れた",
      note: `${AI_NAME} ・ スキル「台帳に入れる」・ 完了`,
    },
  ],
};

/** 作る小窓を開いた時に入れてある値（「チケットを作る」を押した時も同じ） */
export const CREATE: RepeatCreateData = {
  title: "発注ナビの新着を台帳に入れる",
  today: "2026-12-27",
  due: "2026-12-28",
  every: "daily",
  time: "06:00",
  skill: "ledger",
  aiName: AI_NAME,
};

/** (a) 一覧：くり返すチケットの行に印 */
export const REPEAT_LIST: TicketRepeatViewProps = {
  rows: ROWS,
  createHref: `${HERE}?state=create`,
};
/** (b) 詳細：項目の並びに くり返し・実行・次に回る時 */
export const REPEAT_DETAIL: TicketRepeatViewProps = { ...REPEAT_LIST, detail: DETAIL };
/** (c) 作る小窓：くり返す（しない／毎日／毎週／毎月＋時刻）と、自分のAIに実行させるスキル */
export const REPEAT_CREATE: TicketRepeatViewProps = { ...REPEAT_LIST, create: CREATE };
/** (d) スマホ幅の一覧：くり返すチケットだけに絞った形（行ごとの箱に変わる） */
export const REPEAT_PHONE: TicketRepeatViewProps = { ...REPEAT_LIST, only: "repeat" };
/** チケットがまだ無い */
export const REPEAT_EMPTY: TicketRepeatViewProps = { rows: [], createHref: `${HERE}?state=create` };
