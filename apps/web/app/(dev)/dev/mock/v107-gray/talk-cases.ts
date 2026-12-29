// AI と会話する欄の下見（K-2052）の場所 6 つと、場合の一覧。値だけを置く（動きは talk-sim.ts・絵は render-talk.tsx）
import type { TalkItem, TalkNotice, TalkPhase, TalkView } from "@/components/k/talk";
import { TALK_MAX } from "@/components/k/talk";

export type PlaceId = "room" | "thread" | "ticket" | "create" | "interview" | "draft";
export interface Place {
  id: PlaceId;
  /** 場所のボタンの字 */
  name: string;
  path: string;
  label: string;
  placeholder: string;
  seeing?: string;
  /** いつも読む物（外す × を出さない） */
  seeingFixed?: true;
  start: { title: string; text: string; picks: readonly string[] };
  /** 自分の PC の AI とじかに話す所（資料・許可・モデル・@ の働きと、許可の問いが在る） */
  direct: boolean;
  talk: readonly TalkItem[];
}

const me = (id: string, text: string, time: string): TalkItem => ({ kind: "me", id, text, time });
const ai = (id: string, text: string, time: string, did?: string): TalkItem => ({ kind: "ai", id, text, time, did });
const day: TalkItem = { kind: "day", id: "day", text: "今日 12/29（火）" };

const TABLE =
  "今週が期限の物は 3 件です。**見積**から始めるのがよさそうです。\n\n| チケット | 期限 | 今 |\n|---|---|---|\n| 更新の見積を作る | 12/29 | 未着手 |\n| 請求書を送る | 12/30 | 確認中 |\n| 週次の報告を書く | 12/31 | 未着手 |\n\n1. 見積の条件を先方に確かめる\n2. 請求書は承認を待つ\n3. 報告は金曜の朝に書く";

export const PLACES: readonly Place[] = [
  {
    id: "room",
    name: "AI と話す",
    path: "AI の部屋 › 話す",
    label: "高本のAI に話す",
    placeholder: "高本のAI に話す",
    start: {
      title: "何から始めますか",
      text: "考えの整理・段取り・文章の下書きなど、何でも話せます",
      picks: ["今週の段取りを一緒に考えて", "お礼のメールを下書きして"],
    },
    direct: false,
    talk: [day, me("m1", "今週、先に片づける物はどれ？", "9:12"), ai("a1", TABLE, "9:12", "3 つの操作 ・ 12秒")],
  },
  {
    id: "thread",
    name: "スレッド",
    path: "AI の部屋 › スレッド",
    label: "高本のAI に答える",
    placeholder: "このスレッドに答える",
    start: { title: "まだやり取りがありません", text: "AI からの問いや報告が、ここに届きます", picks: [] },
    direct: false,
    talk: [
      day,
      ai("a1", "EG-126「更新の見積を作る」の下書きができました。税込と税別のどちらで出しますか。", "10:20"),
      me("m1", "税込でお願いします", "10:24"),
      ai("a2", "税込に直しました。金額は 1,320,000 円です。承認待ちに置いてあります。", "10:24", "2 つの操作 ・ 8秒"),
    ],
  },
  {
    id: "ticket",
    name: "チケットの右",
    path: "チケットの詳細 › 右の「AI」",
    label: "高本のAI に話す",
    placeholder: "このチケットのことを話す",
    seeing: "EG-128 の本文",
    seeingFixed: true,
    start: {
      title: "このチケットのことを話せます",
      text: "困っていることや、直したいことを書いてください",
      picks: ["足りない確認項目は？", "本文を短くして"],
    },
    direct: false,
    talk: [
      day,
      me("m1", "確認項目に足りない物はある？", "11:02"),
      ai("a1", "2 つ足すとよさそうです。\n\n- 宛名が先方の正式な名前か\n- 支払期日が 1/31 か", "11:02"),
    ],
  },
  {
    id: "create",
    name: "チケットを作る",
    path: "チケットを作る › 右の会話",
    label: "高本のAI に話す",
    placeholder: "何を作りたいか話す",
    start: {
      title: "何を作りたいか、話しかけてください",
      text: "ざっくりで構いません。AI が題名・本文・確認項目の案を出します",
      picks: ["請求書を送る仕事を作りたい", "来週の打合せの準備"],
    },
    direct: false,
    talk: [
      day,
      me("m1", "12 月分の請求書を送る仕事を作りたい", "13:40"),
      ai("a1", "題名は「12 月分の請求書を送る」でどうでしょう。送り先と期限を教えてください。", "13:40"),
    ],
  },
  {
    id: "interview",
    name: "はじめの設定",
    path: "はじめの設定 › 自分のAIと話す",
    label: "自分のAI に話す",
    placeholder: "聞く・頼む・相談する",
    start: {
      title: "まず、何をしている会社ですか？",
      text: "訊かれたことに答えるだけで、目標や担当業務のたたき台ができます",
      picks: ["受託・制作", "店舗・サービス業", "EC・物販"],
    },
    direct: true,
    talk: [
      day,
      ai("a1", "まず、何をしている会社ですか？", "14:00"),
      me("m1", "受託の開発をしています。5 人の会社です", "14:01"),
      ai("a2", "ありがとうございます。いま一番時間を取られている仕事は何ですか？", "14:01", "1 つの操作 ・ 4秒"),
      { kind: "note", id: "n1", text: "覚えました：業種：受託の開発" },
    ],
  },
  {
    id: "draft",
    name: "たたき台を直す",
    path: "はじめの設定 › たたき台を確かめる",
    label: "自分のAI に話す",
    placeholder: "違うところを言う",
    seeing: "目標 3 件・担当業務 5 件のたたき台",
    start: {
      title: "違うところがあれば教えてください",
      text: "たたき台を見ながら、言葉で直せます",
      picks: ["目標の数を減らして", "担当業務に経理を足して"],
    },
    direct: true,
    talk: [
      day,
      me("m1", "目標の 2 つ目は、今年はやりません", "15:10"),
      ai("a1", "2 つ目の目標を外した案にしました。承認すると、たたき台に反映されます。", "15:10", "2 つの操作 ・ 6秒"),
    ],
  },
];

/** 場合ごとの始めの形。書いてある物だけを、場所の会話に重ねる */
export interface Seed {
  talk?: "none" | "long";
  add?: readonly TalkItem[];
  phase?: TalkPhase;
  view?: TalkView;
  notices?: readonly TalkNotice[];
  off?: string;
  readOnly?: string;
  draft?: string;
}
/** 開いた後に見本が自分で動く物・送った時の返り方 */
export type CaseRun =
  | "slow-send"
  | "send-fails"
  | "work"
  | "work-tools"
  | "write"
  | "write-cut"
  | "ask"
  | "other-window"
  | "fresh"
  | "file-type"
  | "file-big"
  | "file-many"
  | "file-slow"
  | "file-fail";
export interface TalkCase {
  id: string;
  group: "書く・送る" | "資料" | "返事" | "許可" | "使えない時" | "会話の形";
  label: string;
  /** 見る人への試し方（1 行） */
  how: string;
  /** じかに話す所（はじめの設定・たたき台）だけで起きる */
  direct?: true;
  run?: CaseRun;
  seed?: Seed;
}

const PC_ACT = { label: "PC をつなぐ", href: "/setup/bridge" };

export const CASES: readonly TalkCase[] = [
  {
    id: "ready",
    group: "書く・送る",
    label: "ふつうに話す",
    how: "書いて Enter で送ると、見本の返事が返ります。Shift＋Enter で改行します。",
  },
  {
    id: "empty-send",
    group: "書く・送る",
    label: "何も書かずに送る",
    how: "空のまま Enter や送るボタンを押しても、送られません。",
  },
  {
    id: "too-long",
    group: "書く・送る",
    label: "長すぎる",
    how: "1 回に送れるのは 20,000 字までです。何字多いかが出て、送れません。",
    seed: { draft: "長い文の見本です。".repeat(2230) },
  },
  {
    id: "near-long",
    group: "書く・送る",
    label: "もうすぐ長すぎる",
    how: "残りの字数が出ます。まだ送れます。",
    seed: { draft: "あ".repeat(TALK_MAX - 120) },
  },
  {
    id: "slow-send",
    group: "書く・送る",
    label: "送っている間の二度押し",
    how: "書いて送り、すぐにもう一度押してください。2 回は送られません。",
    run: "slow-send",
    seed: { draft: "続けて 2 回押してみてください" },
  },
  {
    id: "ime",
    group: "書く・送る",
    label: "日本語の変換中の Enter",
    how: "変換を決める Enter では送られません。決めた後の Enter で送ります。",
  },
  {
    id: "send-fails",
    group: "書く・送る",
    label: "送れなかった",
    how: "送ると 1 回目は失敗します。言葉は残り、「もう一度送る」で送れます。",
    run: "send-fails",
    seed: { draft: "この言葉は 1 回目に失敗します" },
  },

  {
    id: "file-type",
    group: "資料",
    label: "付けられない種類",
    how: "付けられない種類の資料を置いたところです。訳が出て、付きません。",
    direct: true,
    run: "file-type",
  },
  {
    id: "file-big",
    group: "資料",
    label: "大きすぎる",
    how: "5 MB の資料を置いたところです。1 つ 4 MB までです。",
    direct: true,
    run: "file-big",
  },
  {
    id: "file-many",
    group: "資料",
    label: "数が多すぎる",
    how: "7 個を一度に置いたところです。5 個だけ付きます。",
    direct: true,
    run: "file-many",
  },
  {
    id: "file-slow",
    group: "資料",
    label: "上げている途中",
    how: "上げ終わるまで（6 秒）送れません。押すと訳が出ます。",
    direct: true,
    run: "file-slow",
    seed: { draft: "この資料をまとめて" },
  },
  {
    id: "file-fail",
    group: "資料",
    label: "上げるのに失敗",
    how: "丸い矢印でもう一度上げるか、× で外すと送れます。",
    direct: true,
    run: "file-fail",
    seed: { draft: "この資料をまとめて" },
  },

  {
    id: "thinking",
    group: "返事",
    label: "考え中",
    how: "Kaname の読み込み中の印（積み石）と、かかった時間が動きます。四角で止められます。",
    run: "work",
  },
  {
    id: "tools",
    group: "返事",
    label: "道具を使っている途中",
    how: "何をしているかと、手順のどこまで来たかが出ます。",
    run: "work-tools",
  },
  {
    id: "writing",
    group: "返事",
    label: "返事を書いている途中",
    how: "字が少しずつ出ます。四角で止めてみてください。",
    run: "write",
  },
  {
    id: "stopped",
    group: "返事",
    label: "止めた",
    how: "止めた所までの返事が残り、そのまま続けて話せます。",
    seed: {
      add: [
        me("m9", "来月の予定も出して", "16:00"),
        {
          kind: "ai",
          id: "a9",
          text: "来月の予定は、まず 1 週目に",
          time: "16:00",
          cut: "あなたが止めました。ここまでの返事です",
        },
      ],
    },
  },
  {
    id: "cut",
    group: "返事",
    label: "途中で切れた",
    how: "切れた所まで残ります。そのまま続きを頼めます。",
    run: "write-cut",
  },
  {
    id: "again",
    group: "返事",
    label: "もう一度・書き直す・写す",
    how: "返事の下の「写す」「もう一度」、自分の言葉にかざすと「書き直す」が出ます。",
    direct: true,
  },

  {
    id: "ask",
    group: "許可",
    label: "許可を聞く",
    how: "「今回だけ許可」「いつも許可」「許可しない」のどれかを押すと、続きが動きます。",
    direct: true,
    run: "ask",
  },
  {
    id: "ask-expired",
    group: "許可",
    label: "答えないまま時間切れ",
    how: "実行せずに止まります。もう一度頼めます。",
    direct: true,
    seed: {
      add: [
        me("m9", "古い資料を消しておいて", "16:00"),
        { kind: "ask", id: "q9", title: "ファイルを消していいですか", state: "expired" },
      ],
    },
  },

  {
    id: "no-pc",
    group: "使えない時",
    label: "PC がまだつながっていない",
    how: "書く欄は閉じ、つなぐ所へのボタンだけが出ます。",
    seed: {
      off: "PC をつなぐと話せます",
      notices: [
        { id: "pc", tone: "warn", title: "PC がまだつながっていません", text: "話すには PC が要ります", act: PC_ACT },
      ],
    },
  },
  {
    id: "asleep",
    group: "使えない時",
    label: "PC が閉じている",
    how: "開くと続きから話せます。送った言葉は残っています。",
    seed: {
      off: "PC を開くと話せます",
      notices: [
        {
          id: "pc",
          tone: "danger",
          title: "AI が止まりました",
          text: "PC が閉じています。開くと、続きから話せます。送った言葉は残っています",
        },
      ],
    },
  },
  {
    id: "quota-own",
    group: "使えない時",
    label: "自分のプランの枠を使い切った",
    how: "戻る時刻の 1 文だけを出します。Kaname の側では止めません。",
    seed: { notices: [{ id: "q", tone: "info", text: "Claude の枠を使い切ったので止まりました。18:10 に戻ります" }] },
  },
  {
    id: "quota-company",
    group: "使えない時",
    label: "会社の AI の枠を使い切った",
    how: "本物では、書いた字を残したまま、使う AI を選ぶ画面へ移ります。下は移った先の頭の文です。",
    seed: {
      off: "使う AI を選ぶと話せます",
      draft: "",
      notices: [
        {
          id: "q",
          tone: "warn",
          text: "今月の会社の AI の枠を使い切ったので、続けるには自分の AI をつないでください",
          act: { label: "使う AI を選ぶ", href: "/account/ai-link" },
        },
      ],
    },
  },
  {
    id: "read-only",
    group: "使えない時",
    label: "見るだけの人",
    how: "会話は読めます。書く欄の代わりに 1 行だけ出ます。",
    seed: { readOnly: "見るだけの権限なので、ここでは話せません" },
  },
  {
    id: "no-right",
    group: "使えない時",
    label: "見る権限が無い",
    how: "会話の中身は出しません。",
    seed: {
      view: {
        kind: "stop",
        title: "この会話は見られません",
        text: "見る権限がありません。要る時は管理者に頼んでください",
      },
    },
  },
  {
    id: "gone",
    group: "使えない時",
    label: "会話が消えた",
    how: "消した会話や、古いリンクで開いた時です。",
    seed: {
      view: {
        kind: "stop",
        title: "この会話はありません",
        text: "消したか、あなたの会話ではありません",
        act: { label: "新しく話す", href: "#" },
      },
    },
  },
  {
    id: "failed",
    group: "使えない時",
    label: "読めなかった",
    how: "通信が切れた時などです。その場で読み直せます。",
    seed: {
      view: {
        kind: "stop",
        title: "会話を読めませんでした",
        text: "通信を確かめて、もう一度読んでください",
        act: { label: "もう一度読む", href: "#" },
      },
    },
  },
  {
    id: "loading",
    group: "使えない時",
    label: "読み込み中",
    how: "会話を読み終えるまでの形です。",
    seed: { view: { kind: "loading" } },
  },

  {
    id: "empty",
    group: "会話の形",
    label: "まだ 0 件",
    how: "例を押すと、そのまま送られます。",
    seed: { talk: "none" },
  },
  {
    id: "long",
    group: "会話の形",
    label: "長い会話",
    how: "上へ戻ると「いちばん下へ」が出ます。いちばん上で前のやりとりを読めます。",
    seed: { talk: "long" },
  },
  {
    id: "fresh",
    group: "会話の形",
    label: "上を読んでいる間に新しい返事",
    how: "上へ戻った形で始まります。4 秒後に返事が来ても、読んでいる所は動きません。",
    run: "fresh",
    seed: { talk: "long" },
  },
  {
    id: "other-window",
    group: "会話の形",
    label: "別の窓で会話が続いた",
    how: "3 秒後に、別の窓で送った言葉と返事が入ります。書きかけの字は消えません。",
    run: "other-window",
    seed: { draft: "書きかけの字" },
  },
];

export const casesOf = (p: Place): readonly TalkCase[] => CASES.filter((c) => p.direct || !c.direct);
export const placeOf = (id: string): Place => PLACES.find((p) => p.id === id) ?? (PLACES[0] as Place);
export const caseOf = (id: string): TalkCase => CASES.find((c) => c.id === id) ?? (CASES[0] as TalkCase);

export function longTalk(from: number, count: number): TalkItem[] {
  return Array.from({ length: count }, (_, i): TalkItem[] => {
    const n = from + i;
    return [
      me(`lm${n}`, `${n} 回目の問いです。前の話の続きを教えて`, "8:00"),
      ai(`la${n}`, `${n} 回目の返事です。\n\n- 前の話の要点は 2 つです\n- 次にする事は、先方への確かめです`, "8:00"),
    ];
  }).flat();
}
