// チケット（くり返し）の仮の値（K-2007）。顧客 ENGINE BASE・見ている人は 高本・今は 12/27（日）10:00
//   くり返すチケットの番号は EG-128（詳細の頭の番号は本番の部品 PageTop が持つ見本の番号で、それに合わせた）。
//   動く時にする事は、このチケットの本文・確認項目・使うスキルそのまま（くり返し専用の別の中身は持たない）
import type { RepeatNow, RepeatRule } from "./rule";
import type { RepeatCreateData, RepeatDetailData, TicketRepeatViewProps, TicketRowData } from "./types";

const HERE = "/dev/mock/v2/v2-ticket-repeat";
const AI_NAME = "高本のAI";
const TODAY = "2026-12-27";
/** 下絵の「今」（時計は読まない） */
const NOW: RepeatNow = { ymd: TODAY, time: "10:00" };
/** 土日のほかの休みの日（祝日）：元日・成人の日 */
const REST_DAYS: readonly string[] = ["2027-01-01", "2027-01-11"];

const ROWS: readonly TicketRowData[] = [
  {
    id: "t-128",
    number: "EG-128",
    title: "発注ナビの新着を台帳に入れる",
    kind: "タスク",
    stage: "未着手",
    assignee: "高本",
    due: "12/28",
    repeat: "毎日 6:00",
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
    repeat: "毎週 月 9:00",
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
    repeat: "毎月 月末 17:00",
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

/** くり返しの決め：毎日 6:00・12/1 から・終わりなし・休みの日もそのまま動く */
const DAILY: RepeatRule = {
  on: true,
  paused: false,
  unit: "daily",
  weekdays: [1],
  monthDay: "1",
  intervalN: "3",
  intervalUnit: "day",
  time: "6:00",
  from: "2026-12-01",
  until: null,
  holiday: "run",
};
/** くり返さない（普通のチケット）。入れた時の最初の決めは 毎日 9:00・明日から */
const OFF: RepeatRule = { ...DAILY, on: false, time: "9:00", from: "2026-12-28" };
/** 毎週 月・水・金 9:00・12/28 から 3/31 まで・休みの日は次の営業日に動く */
const WEEKLY: RepeatRule = {
  ...DAILY,
  unit: "weekly",
  weekdays: [1, 3, 5],
  time: "9:00",
  from: "2026-12-28",
  until: "2027-03-31",
  holiday: "next",
};
/** 毎月 月末 17:00・休みの日は前の営業日に動く */
const MONTHLY: RepeatRule = { ...DAILY, unit: "monthly", monthDay: "last", time: "17:00", holiday: "prev" };
/** 3 日ごと 6:00（数字と時刻は全角で入れた字のまま）・休みの日に当たる回は飛ばす */
const INTERVAL: RepeatRule = { ...DAILY, unit: "interval", intervalN: "３", time: "６：００", holiday: "skip" };
/** 入れた字が読めない：間隔 0・時刻 25:00・いつまで が いつから より前 */
const INVALID: RepeatRule = { ...DAILY, unit: "interval", intervalN: "0", time: "25:00", until: "2026-11-30" };

const DETAIL: RepeatDetailData = {
  rowId: "t-128",
  number: "EG-128",
  href: `${HERE}?state=detail`,
  title: "発注ナビの新着を台帳に入れる",
  today: TODAY,
  due: "2026-12-28",
  start: "2026-12-28",
  skill: "ledger",
  aiName: AI_NAME,
  rule: DAILY,
  sections: [
    { key: "goal", label: "目的", text: "発注ナビに出た新着の案件を、台帳「案件」に入れる" },
    {
      key: "steps",
      label: "手順",
      text: "発注ナビの新着の一覧を開く\n前の回より後に出た案件を 1 件ずつ読む\n予算 50 万円以上・納期 1 か月以上の案件だけ、台帳「案件」に 1 行ずつ入れる",
    },
    {
      key: "checks",
      label: "確認項目",
      text: "同じ案件を 2 回入れていない\n台帳の「出どころ」に 発注ナビ と入っている\n入れなかった案件は、理由をやり取りに残している",
    },
    {
      key: "done",
      label: "完了の条件",
      text: "その回の新着が、台帳「案件」に 1 件ずつ入っている",
    },
  ],
  runs: [
    {
      id: "r-1227",
      when: "12/27（日）6:00",
      day: "12/27",
      ymd: "2026-12-27",
      result: "完了 ・ 新着 3 件を台帳に入れた",
      number: "EG-149",
      href: `${HERE}?state=run`,
      report:
        "新着 5 件を読み、条件に合う 3 件を台帳「案件」に入れました。\n入れなかった 2 件（予算が 50 万円より下）は、理由をやり取りに残しました。",
    },
    {
      id: "r-1226",
      when: "12/26（土）6:00",
      day: "12/26",
      ymd: "2026-12-26",
      result: "完了 ・ 新着 0 件（入れる物なし）",
      number: "EG-146",
      href: `${HERE}?state=run`,
      report: "前の回より後に出た案件はありませんでした。台帳は変えていません。",
    },
    {
      id: "r-1225",
      when: "12/25（金）6:00",
      day: "12/25",
      ymd: "2026-12-25",
      result: "完了 ・ 新着 5 件を台帳に入れた",
      number: "EG-141",
      href: `${HERE}?state=run`,
      report:
        "新着 6 件を読み、条件に合う 5 件を台帳「案件」に入れました。\n入れなかった 1 件（納期が 1 か月より短い）は、理由をやり取りに残しました。",
    },
  ],
};
const detailWith = (rule: RepeatRule): RepeatDetailData => ({ ...DETAIL, rule });

/** 「チケットを作る」を押した時に入れてある値：普通のチケット（くり返さない） */
export const CREATE: RepeatCreateData = {
  title: "発注ナビの新着を台帳に入れる",
  today: TODAY,
  due: "2026-12-28",
  skill: "ledger",
  aiName: AI_NAME,
  rule: OFF,
};

/** 一覧：くり返すチケットの行に印。題名 EG-128 を押すと詳細が開く */
export const REPEAT_LIST: TicketRepeatViewProps = {
  rows: ROWS,
  createHref: `${HERE}?state=create`,
  now: NOW,
  restDays: REST_DAYS,
  detail: DETAIL,
};
const detailState = (rule: RepeatRule): TicketRepeatViewProps => ({
  ...REPEAT_LIST,
  screen: "detail",
  detail: detailWith(rule),
});
/** 詳細：くり返す（毎日 6:00） */
export const REPEAT_DETAIL: TicketRepeatViewProps = detailState(DAILY);
/** 詳細：くり返さない（下の欄は畳まれている） */
export const REPEAT_DETAIL_OFF: TicketRepeatViewProps = detailState({ ...DAILY, on: false });
/** 詳細：一時的に止めている */
export const REPEAT_DETAIL_PAUSED: TicketRepeatViewProps = detailState({ ...DAILY, paused: true });
/** 詳細：「くり返しをやめる」の確かめの小窓 */
export const REPEAT_DETAIL_STOP: TicketRepeatViewProps = { ...REPEAT_DETAIL, stopAsk: true };
/** 詳細：毎月 月末・休みの日は前の営業日 */
export const REPEAT_DETAIL_MONTHLY: TicketRepeatViewProps = detailState(MONTHLY);
/** 詳細：決まった間隔（全角で入れた字）・休みの日は飛ばす */
export const REPEAT_DETAIL_INTERVAL: TicketRepeatViewProps = detailState(INTERVAL);
/** 詳細：入れた字が読めない（欄の下に誤りの文） */
export const REPEAT_DETAIL_INVALID: TicketRepeatViewProps = detailState(INVALID);
/** 動いた回のチケット（12/27 の回） */
export const REPEAT_RUN: TicketRepeatViewProps = { ...REPEAT_LIST, screen: "run", runId: "r-1227" };
/** 作る小窓：普通のチケット（くり返さない） */
export const REPEAT_CREATE: TicketRepeatViewProps = { ...REPEAT_LIST, create: CREATE };
/** 作る小窓：詳細と同じ くり返しの欄 を入れた形（毎週 月・水・金 9:00） */
export const REPEAT_CREATE_ON: TicketRepeatViewProps = { ...REPEAT_LIST, create: { ...CREATE, rule: WEEKLY } };
/** スマホ幅の一覧：くり返すチケットだけに絞った形（行ごとの箱に変わる） */
export const REPEAT_PHONE: TicketRepeatViewProps = { ...REPEAT_LIST, only: "repeat" };
/** チケットがまだ無い */
export const REPEAT_EMPTY: TicketRepeatViewProps = {
  rows: [],
  createHref: `${HERE}?state=create`,
  now: NOW,
  restDays: REST_DAYS,
};
