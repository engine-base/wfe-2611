// 自分の設定 › お知らせ（K-2014）：口 getNotificationSettings の答えの出来事 → 画面の行と届け方。
//   純粋な関数だけ（本体の notify-shape だけを読む）。口がプッシュを返すようになったら（全部の行に真偽の push）、届け方は 3 つになる
import { EVENT_ROWS } from "@/features/F10/account/notify-shape";

export type NoticeChannel = "bell" | "mail" | "push";

/** 出来事の 1 つ（口の答え。push は今の口には無い） */
export interface NoticeEvent {
  key: string;
  bell: boolean;
  mail: boolean;
  fixed: boolean;
  push?: unknown;
}
/** 画面の 1 行の値 */
export interface NoticeRowValue {
  key: string;
  name: string;
  detail: string;
  bell: boolean;
  mail: boolean;
  push: boolean;
  fixed: boolean;
}

/** 出来事の字と並び：本体の 7 つの後に、v2 で増える 2 つ（答えに在る時だけ出る） */
export const NOTICE_ROWS: readonly { key: string; name: string; detail: string }[] = [
  ...EVENT_ROWS,
  { key: "notice", name: "運営からのお知らせ", detail: "障害・メンテナンス" },
  { key: "inquiry", name: "問い合わせに返答が来た", detail: "" },
];

/** 口がプッシュを返しているか：行が 1 つ以上で、全部の行の push が真偽 */
export function hasPush(events: readonly NoticeEvent[]): boolean {
  return events.length > 0 && events.every((e) => typeof e.push === "boolean");
}

/** 答えの出来事 → 決まった順の行（答えに無い出来事・表に無い出来事は出さない） */
export function toNoticeRows(events: readonly NoticeEvent[]): NoticeRowValue[] {
  return NOTICE_ROWS.flatMap((r) => {
    const e = events.find((x) => x.key === r.key);
    return e
      ? [{ ...r, bell: e.bell, mail: e.mail, push: typeof e.push === "boolean" ? e.push : false, fixed: e.fixed }]
      : [];
  });
}

const BASE_CHANNELS: readonly { key: NoticeChannel; label: string }[] = [
  { key: "bell", label: "ベル" },
  { key: "mail", label: "メール" },
];
/** 届け方の並び（プッシュは口が返す時だけ） */
export function channelsOf(push: boolean): { key: NoticeChannel; label: string }[] {
  return push ? [...BASE_CHANNELS, { key: "push", label: "プッシュ" }] : [...BASE_CHANNELS];
}

/** 押した 1 行の送る値（押した届け方だけを替える。口がプッシュを返さない時は push の鍵を付けない） */
export function noticePatch(
  row: Pick<NoticeRowValue, "key" | "bell" | "mail" | "push">,
  channel: NoticeChannel,
  value: boolean,
  push: boolean,
): { key: string; bell: boolean; mail: boolean; push?: boolean } {
  const base = {
    key: row.key,
    bell: channel === "bell" ? value : row.bell,
    mail: channel === "mail" ? value : row.mail,
  };
  return push ? { ...base, push: channel === "push" ? value : row.push } : base;
}

/** 静かにする時間に止める物の名前 */
export const quietWhat = (push: boolean): string => (push ? "メールとプッシュ" : "メール");
/** 箱「出来事」の右上の字 */
export const asideOf = (push: boolean): string =>
  push ? "受け箱（ベル）・メール（まとめて）・プッシュ（アプリ）" : "受け箱（ベル）とメール（まとめて）";
