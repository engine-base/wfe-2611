// 地図の下絵の見本（K-2073）：予約サイトを作る仕事の作り物。形は本物の口の答え（listTickets の行・ticket_links）と同じ。
//   今日は 2027-01-05 に固定（期限切れの印を、開く日で変えない）
import type { MapLink, MapTicket } from "@/features/F7/map/map-model";
import { stageOf } from "../f7/states/masters";

const TODAY = "2027-01-05";

const PEOPLE = { 佐藤: "u-sato", 鈴木: "u-suzuki", 田中: "u-tanaka", 山本: "u-yamamoto" } as const;
const MILESTONES = { 試し: "試しに使ってもらう", 公開: "公開", 改良: "公開の後の改良" } as const;
type Who = keyof typeof PEOPLE | null;
type Milestone = keyof typeof MILESTONES | null;

/** 番号・題名・状態・担当者・期限・マイルストーン・親の番号 */
type Line = readonly [number, string, string, Who, string | null, Milestone, (number | null)?];

const idOf = (n: number): string => `YS-${n}`;

// prettier-ignore
const LINES: readonly Line[] = [
  [10, "作る物を決める", "作業中", "佐藤", "2027-01-15", "試し"],
  [11, "お店の人に困り事を聞く", "完了", "佐藤", "2026-12-10", "試し", 10],
  [12, "必要な画面を書き出す", "完了", "佐藤", "2026-12-18", "試し", 10],
  [13, "予約の決まり（締め切り・取り消し）を決める", "承認待ち", "佐藤", "2027-01-08", "試し", 10],
  [20, "画面を作る", "作業中", "鈴木", "2027-02-05", "試し"],
  [21, "色と字の決まりを作る", "完了", "鈴木", "2026-12-25", "試し", 20],
  [22, "トップの画面を作る", "作業中", "鈴木", "2027-01-12", "試し", 20],
  [23, "予約する画面を作る", "未着手", "鈴木", "2027-01-20", "試し", 20],
  [24, "メニューの画面を作る", "未着手", null, "2027-01-22", "試し", 20],
  [25, "よくある質問の画面を作る", "未着手", "山本", "2027-01-04", "公開", 20],
  [26, "お店の写真をもらう", "保留", "山本", "2027-01-10", "試し", 20],
  [27, "写真を画面に入れる", "未着手", "山本", "2027-01-26", "公開", 20],
  [30, "予約のしくみを作る", "作業中", "田中", "2027-02-12", "試し"],
  [31, "空いている時間を出す", "確認中", "田中", "2027-01-09", "試し", 30],
  [32, "予約を受け付ける", "未着手", "田中", "2027-01-21", "試し", 30],
  [33, "予約の知らせをメールで送る", "未着手", "田中", "2027-01-28", "試し", 30],
  [34, "予約を取り消せるようにする", "未着手", null, "2027-02-02", "公開", 30],
  [35, "前払いを受け取る", "未着手", "田中", "2027-02-12", "公開", 30],
  [36, "決済の会社に申し込む", "作業中", "佐藤", "2027-01-03", "公開", 35],
  [37, "カードで払えるようにする", "未着手", "田中", "2027-02-05", "公開", 35],
  [38, "領収書を出す", "未着手", "田中", "2027-02-12", "公開", 35],
  [40, "確かめる", "未着手", "山本", "2027-02-26", "公開"],
  [41, "お店の人に試してもらう", "未着手", "山本", "2027-02-19", "公開", 40],
  [42, "スマホで全部の画面を見る", "未着手", "鈴木", "2027-02-22", "公開", 40],
  [43, "見つかった所を直す", "未着手", "田中", "2027-02-26", "公開", 40],
  [50, "公開する", "未着手", "佐藤", "2027-03-05", "公開"],
  [51, "サイトの住所を取る", "未着手", "佐藤", "2027-01-16", "公開", 50],
  [52, "お客様へのお知らせを書く", "未着手", "山本", "2027-03-01", "公開", 50],
  [53, "本番に出す", "未着手", "田中", "2027-03-05", "公開", 50],
  [60, "毎月の数字をまとめる形を決める", "未着手", null, null, "改良"],
  [61, "ほかの予約サイトを調べる", "完了", "佐藤", "2026-12-08", null],
];

/** 先にやる物 → あとに続く物 */
const ORDER: readonly (readonly [number, number])[] = [
  [61, 11],
  [11, 12],
  [12, 13],
  [12, 21],
  [21, 22],
  [22, 23],
  [21, 24],
  [26, 27],
  [22, 27],
  [12, 31],
  [13, 32],
  [31, 32],
  [32, 33],
  [32, 34],
  [32, 23],
  [36, 37],
  [32, 37],
  [37, 38],
  [20, 40],
  [30, 40],
  [41, 43],
  [42, 43],
  [43, 53],
  [51, 53],
  [43, 52],
];

const personOf = (who: Who): MapTicket["assignee"] => (who ? { id: PEOPLE[who], display_name: who } : null);

export const SAMPLE_TICKETS: readonly MapTicket[] = LINES.map(([n, title, stage, who, due, milestone, parent]) => ({
  id: idOf(n),
  number: idOf(n),
  title,
  stage: { ...stageOf(stage) },
  assignee: personOf(who),
  parent_ticket_id: parent ? idOf(parent) : null,
  due_on: due,
  overdue: due !== null && due < TODAY && stage !== "完了",
  milestone: milestone ? { id: milestone, name: MILESTONES[milestone] } : null,
}));

export const SAMPLE_LINKS: readonly MapLink[] = [
  ...ORDER.map(([before, after]) => ({
    id: `l-${before}-${after}`,
    kind: "follows" as const,
    from_ticket_id: idOf(after),
    to_ticket_id: idOf(before),
  })),
  {
    id: "l-outside",
    kind: "follows",
    from_ticket_id: idOf(51),
    to_ticket_id: "outside-kr-12",
    outside: { number: "KR-12", title: "住所の代金の支払いを通す", done: false },
  },
];
