// ガントのまとめ方のまとまり 1 つ（K-2056）。listTickets の答え meta.groups の形を API と画面で 1 か所から読む（写しを作らない）。
/** 「なし」（担当者なし・マイルストーンなし）は id も name も null */
export interface GanttGroupHead {
  id: string | null;
  name: string | null;
  count: number;
  start: string;
  end: string;
}
