// 地図の下絵の「多い」見本（K-2073）：12 の親に 24 件ずつで 300 件。作り方は決まった式だけ（開くたびに同じ形になる）
import type { MapLink, MapTicket } from "@/features/F7/map/map-model";
import { stageOf } from "../f7/states/masters";

const PARENTS = 12;
const KIDS = 24;
/** 1 つの親の中で、つながる 1 本の列の長さ */
const RUN = 6;
const TODAY = "2027-01-02";
const WORKS = ["調べる", "案を出す", "形を決める", "作る", "確かめる", "お客様に見せる"] as const;
const TOPICS = [
  "受付",
  "案内",
  "支払い",
  "知らせ",
  "検索",
  "予約",
  "会員",
  "在庫",
  "配送",
  "分析",
  "設定",
  "公開",
] as const;
const PEOPLE = ["佐藤", "鈴木", "田中", "山本"] as const;

const at = <T>(all: readonly T[], i: number): T => all[i % all.length] as T;
const dayOf = (offset: number): string =>
  new Date(Date.parse(`${TODAY}T00:00:00Z`) + offset * 86_400_000).toISOString().slice(0, 10);
const parentId = (p: number): string => `MN-${p * 100 + 100}`;
const kidId = (p: number, k: number): string => `MN-${p * 100 + 101 + k}`;

/** 前の親ほど進んでいる */
function stageName(p: number, k: number): string {
  const step = k % RUN;
  const doneTo = RUN - p;
  if (step < doneTo) return "完了";
  return step === doneTo || (step === 0 && k % 4 === 0 && p < 8) ? "作業中" : "未着手";
}

const person = (i: number): NonNullable<MapTicket["assignee"]> => {
  const name = at(PEOPLE, i);
  return { id: `u-${i % PEOPLE.length}`, display_name: name };
};

function rowOf(id: string, title: string, stage: string, due: string, who: number, parent: string | null): MapTicket {
  return {
    id,
    number: id,
    title,
    stage: { ...stageOf(stage) },
    assignee: person(who),
    parent_ticket_id: parent,
    due_on: due,
    overdue: due < TODAY && stage !== "完了",
    milestone: null,
  };
}

const range = (n: number): number[] => Array.from({ length: n }, (_, i) => i);

export const MANY_TICKETS: readonly MapTicket[] = range(PARENTS).flatMap((p) => [
  rowOf(parentId(p), `${at(TOPICS, p)}のしくみを作る`, p < 8 ? "作業中" : "未着手", dayOf(p * 9 + 10), p, null),
  ...range(KIDS).map((k) =>
    rowOf(
      kidId(p, k),
      `${at(TOPICS, p)}の ${Math.floor(k / RUN) + 1} つめを${at(WORKS, k)}`,
      stageName(p, k),
      dayOf(p * 9 + (k % RUN) * 2 - 8),
      p + k,
      parentId(p),
    ),
  ),
]);

const link = (before: string, after: string): MapLink => ({
  id: `l-${before}-${after}`,
  kind: "follows",
  from_ticket_id: after,
  to_ticket_id: before,
  source: "text",
  basis: { number: after, quote: `${before} の後に始める。` },
});
export const MANY_LINKS: readonly MapLink[] = range(PARENTS).flatMap((p) =>
  range(KIDS)
    .filter((k) => k % RUN > 0)
    .map((k) => link(kidId(p, k - 1), kidId(p, k))),
);
