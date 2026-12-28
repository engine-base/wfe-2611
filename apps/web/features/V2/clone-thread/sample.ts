// 会話（スレッド）（/ai/thread）の仮の値（K-2006）。ワークスペースは ENGINE BASE・今日は 12/25（金）
//   相手は自分のAI だけ（決める人 2026-12-27）。会話の一覧の中に、ふつうの会話と、チケットから始まったやりとり（スレッド）が同じ並びで出る。
//   管理者・マネージャーの見え方は 高本 聖斗（高本のAI）、メンバーの見え方は 佐藤 花子（佐藤のAI）
import type { CloneThreadViewProps, ConvRow, ThreadLine } from "./views";

const TODAY = "今日";
const BEFORE = "それ以前";

/** 会話の一覧：ふつうの会話 2 つと、スレッド 4 つ（新しい順） */
const CONVS: readonly ConvRow[] = [
  { id: "c-12", title: "来週の段取りの相談", when: "今日 10:12", group: TODAY, href: "?state=talk" },
  {
    id: "t-152",
    title: "あおば商店 請求書の作成",
    when: "今日 09:42",
    group: TODAY,
    thread: { number: "EG-152", mark: "承認待ちへ" },
    href: "?state=open",
  },
  {
    id: "t-149",
    title: "ひかり亭 問い合わせへの返信",
    when: "今日 09:21",
    group: TODAY,
    thread: { number: "EG-149", mark: "あなたの答え待ち" },
    href: "?state=ask",
  },
  {
    id: "t-140",
    title: "案件サイト 新着の取り込み",
    when: "12/24",
    group: BEFORE,
    thread: { number: "EG-140", mark: "高本のAIが直している" },
  },
  { id: "c-11", title: "提案書の言い回し", when: "12/23", group: BEFORE },
  {
    id: "t-131",
    title: "さくら工務店 着手金の請求書",
    when: "12/22",
    group: BEFORE,
    thread: { number: "EG-131", mark: "終わり" },
  },
];

/** スレッド（EG-152）：2 回直してもらって、承認待ちに上がった。経緯は吹き出しの流れ・覚えた事は最後の 1 行 */
const L_INVOICE: readonly ThreadLine[] = [
  { kind: "day", label: "12/25（金）" },
  { kind: "sys", text: "チケット EG-152「あおば商店 請求書の作成」から始まったスレッド" },
  {
    kind: "msg",
    id: "m1",
    side: "ai",
    time: "09:31",
    text: "あおば商店の請求書を下書きしました。金額は 税抜 1,660,000 円、期日は 請求日から 30 日 です。確かめてください。",
  },
  {
    kind: "msg",
    id: "m2",
    side: "me",
    time: "09:33",
    text: "契約は 税込 1,826,000 円。税込の表示に直して。",
  },
  {
    kind: "msg",
    id: "m3",
    side: "ai",
    time: "09:35",
    text: "直しました。税込 1,826,000 円（内 消費税 166,000 円）。内訳の行も足しました。",
  },
  {
    kind: "msg",
    id: "m4",
    side: "me",
    time: "09:36",
    text: "期日は 月末締め翌月末払い。1/31 にして。",
  },
  { kind: "msg", id: "m5", side: "ai", time: "09:38", text: "期日を 2027-01-31 にしました。承認待ちに上げます。" },
  { kind: "sys", text: "承認待ちへ ・ 09:42" },
  { kind: "sys", text: "高本のAI が覚えました：あおば商店は「税込を先に書く」「月末締め翌月末払い」" },
];

/** スレッド（EG-149）：高本のAI が判断できず、あなたに聞いている */
const L_ASK: readonly ThreadLine[] = [
  { kind: "day", label: "12/25（金）" },
  { kind: "sys", text: "チケット EG-149「ひかり亭 問い合わせへの返信」から始まったスレッド" },
  {
    kind: "msg",
    id: "a1",
    side: "ai",
    time: "09:12",
    text: "ひかり亭への一次返信を下書きしました。値引きの質問には触れていません。",
  },
  { kind: "msg", id: "a2", side: "me", time: "09:15", text: "質問には答えて。" },
  {
    kind: "msg",
    id: "a3",
    side: "ai",
    time: "09:21",
    text: "値引きに応じるかどうかは、私では決められません。前にあなたは「初回は値引きしない」と言っていましたが、ひかり亭は紹介の案件です。どうしますか？",
    list: ["値引きしない", "1 割まで", "あなたが直接返す"],
  },
];

/** ふつうの会話（スレッドでない） */
const L_TALK: readonly ThreadLine[] = [
  { kind: "day", label: "12/25（金）" },
  { kind: "msg", id: "c1", side: "me", time: "10:10", text: "来週の段取りを一緒に考えて。" },
  {
    kind: "msg",
    id: "c2",
    side: "ai",
    time: "10:12",
    text: "期限が近い順に並べると、次の 3 つです。",
    list: ["あおば商店 請求書（承認待ち）", "ひかり亭への返信（あなたの答え待ち）", "さくら工務店 提案書の下書き"],
  },
];

/** 管理者・マネージャー（高本 聖斗）の見え方の土台 */
const BASE = {
  name: "高本のAI",
  initial: "高",
  sub: "高本 聖斗 の分身 ・ MacBook Pro で働く ・ 2026/10/12 から一緒に働いている",
  subShort: "MacBook Pro で動いている",
  convs: CONVS,
  backHref: "?state=default",
} as const;

const THREAD_PLACEHOLDER = "このスレッドで高本のAI に伝える（例：あおば商店は来月から税込を先に書いて）";

/** 会話の一覧と、開いたスレッド（EG-152）。スマホ幅は会話の一覧だけ（行を押すと中身） */
export const THREAD: CloneThreadViewProps = {
  ...BASE,
  current: "t-152",
  lines: L_INVOICE,
  mview: "list",
  placeholder: THREAD_PLACEHOLDER,
};
/** スマホ幅：スレッドの行を押して中身を開いた所 */
export const THREAD_OPEN: CloneThreadViewProps = { ...THREAD, mview: "chat" };
/** 高本のAI が判断できず、あなたに聞いている */
export const THREAD_ASK: CloneThreadViewProps = {
  ...BASE,
  current: "t-149",
  lines: L_ASK,
  mview: "chat",
  placeholder: "答えを書いて送る",
  notice: {
    tone: "info",
    title: "高本のAI があなたの答えを待っています",
    text: "下の欄に答えを書いて送ると、続きを進めます。",
  },
};
/** ふつうの会話を開いた所（スレッドと同じ一覧・同じ吹き出しの並び） */
export const THREAD_TALK: CloneThreadViewProps = { ...BASE, current: "c-12", lines: L_TALK, mview: "chat" };
/** 会話もスレッドもまだ無い */
export const THREAD_EMPTY: CloneThreadViewProps = { ...BASE, convs: [], current: null, lines: [], mview: "chat" };
/** AI が止まっている（読めるが、返事は進まない。直すのは運営） */
export const THREAD_STOPPED: CloneThreadViewProps = {
  ...THREAD,
  notice: {
    tone: "warn",
    title: "AI は止まっています",
    text: "会話とスレッドは読めますが、返事は進みません。運営が直しています。",
  },
  off: "AI が動き出すと話せます",
};
/** メンバー（佐藤 花子）の見え方：自分のAI（佐藤のAI）との会話とスレッドだけ */
export const THREAD_MEMBER: CloneThreadViewProps = {
  name: "佐藤のAI",
  initial: "佐",
  sub: "佐藤 花子 の分身 ・ MacBook Air で働く ・ 2026/11/02 から一緒に働いている",
  subShort: "MacBook Air で動いている",
  convs: [
    {
      id: "s-160",
      title: "あおば商店 演出の実装",
      when: "今日 10:06",
      group: TODAY,
      thread: { number: "EG-160", mark: "直してチケットに付けた" },
    },
    { id: "s-c3", title: "トップページの文言の相談", when: "12/23", group: BEFORE },
  ],
  current: "s-160",
  lines: [
    { kind: "day", label: "12/25（金）" },
    { kind: "sys", text: "チケット EG-160「あおば商店 演出の実装」から始まったスレッド" },
    { kind: "msg", id: "s1", side: "me", time: "10:01", text: "演出の 2 つ目、前回の型で下書きして" },
    {
      kind: "msg",
      id: "s2",
      side: "ai",
      time: "10:02",
      text: "フェード → 拡大の型で 1 案作りました。尺が 2.4 秒で、前回の 1.8 秒より長いです。短くしますか？",
    },
    { kind: "msg", id: "s3", side: "me", time: "10:05", text: "2.0 秒にして" },
    {
      kind: "msg",
      id: "s4",
      side: "ai",
      time: "10:06",
      text: "2.0 秒に直しました。実装のチケットに付けています。終わったら「終わり」を押してください。",
    },
    { kind: "sys", text: "承認は要りません（外に出ない作業）" },
  ],
  mview: "chat",
  backHref: "?state=member",
  placeholder: "このスレッドで佐藤のAI に伝える",
};
