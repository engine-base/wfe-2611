// AI と会話する欄（K-2052）の値の形。画面はこの受け口（TalkPort）に値と動きを渡すだけで、欄の中の動きは components/k/talk が全部持つ。
//   受け口の分け方は、会話の土台として選んだ assistant-ui の「外に在る会話をつなぐ形」（messages・isRunning・onNew・onCancel・onEdit・onReload）と同じにしてある。
//   橋渡し：分身の部屋の会話は features/F5/room/talk-port.tsx・PC の会話は components/ai/talk-port.tsx
import type { ReactNode } from "react";

export interface TalkFileRef {
  /** 開くための id。在って、受け口が onOpenFile を持つ時だけ押せる */
  id?: string | undefined;
  name: string;
  /** 画像か（印を替える） */
  image?: boolean | undefined;
  /** 画像の小さな見本（手元の道） */
  preview?: string | undefined;
}

export interface TalkStep {
  text: string;
  state: "done" | "now" | "todo";
}

/** 許可の問いの様子：open＝答え待ち・expired＝答えが来ないまま時間切れ */
export type TalkAskState = "open" | "once" | "always" | "denied" | "expired";
export type TalkAnswer = "once" | "always" | "deny";

export type TalkItem =
  | { kind: "day"; id: string; text: string }
  /** 会話の途中の知らせ（許可した・止まった など） */
  | { kind: "note"; id: string; text: string }
  | {
      kind: "me";
      id: string;
      text: string;
      time?: string | undefined;
      files?: readonly TalkFileRef[] | undefined;
      /** 言葉の上の小さな印（引用・「題名（直した）を AI に渡しました」） */
      above?: string | undefined;
      /** 送れなかった理由。在れば［もう一度送る］を出す */
      failed?: string | undefined;
    }
  | {
      kind: "ai";
      id: string;
      text: string;
      time?: string | undefined;
      /** 書いている途中 */
      live?: boolean | undefined;
      /** 終わった作業の 1 行（「3 つの操作 ・ 12秒」） */
      did?: string | undefined;
      /** 途中で終わった訳（止めた・切れた） */
      cut?: string | undefined;
    }
  /** 考え中・道具を使っている途中 */
  | { kind: "work"; id: string; text: string; steps?: readonly TalkStep[] | undefined; ms?: number | undefined }
  | {
      kind: "ask";
      id: string;
      title: string;
      detail?: string | undefined;
      state: TalkAskState;
      /** 「いつも許可」の対象（「このコマンド」） */
      always?: string | undefined;
    }
  /** 欄に入れる案・問い合わせなど、画面が持つ箱 */
  | { kind: "card"; id: string; node: ReactNode };

/** idle＝書いて送れる・sending＝送っている・running＝AI が動いている・stopping＝止めている */
export type TalkPhase = "idle" | "sending" | "running" | "stopping";

export interface TalkAct {
  label: string;
  onClick?: (() => void) | undefined;
  href?: string | undefined;
}
export interface TalkNotice {
  id: string;
  tone: "info" | "warn" | "danger";
  title?: string | undefined;
  text: ReactNode;
  act?: TalkAct | undefined;
}

/** 会話の場所の形。ready のほかは会話の代わりに出す */
export type TalkView =
  | { kind: "ready" }
  | { kind: "loading" }
  /** 読めない・見られない・もう無い */
  | { kind: "stop"; title: string; text?: string | undefined; act?: TalkAct | undefined };

export type TalkSendResult = { ok: true } | { ok: false; reason?: string | undefined };
export interface TalkSendExtra {
  /** 上げ終えた資料の id */
  files: readonly { id: string; name: string; preview?: string | undefined }[];
  /** 「見ている物」を添えるか（× で外していない） */
  seeing: boolean;
}

export interface TalkOlder {
  more: boolean;
  busy: boolean;
  /** 読めなかった。上の端まで送っても読まず、ボタンを押すのを待つ */
  failed?: boolean | undefined;
  onLoad: () => void;
}

export interface TalkDraft {
  text: string;
  onText: (text: string) => void;
  /** 字は画面が持ち続ける：送っても断られても、欄は字に触らない（資料だけを、断られた時に戻す） */
  keeps?: boolean | undefined;
  /** 送り始めに呼ぶ。返す関数は、送れなかった字を、送った時に開いていた会話の書きかけへ戻す（会話ごとに書きかけを持つ画面だけ） */
  hold?: (() => (sent: string) => void) | undefined;
}
export interface TalkPort {
  items: readonly TalkItem[];
  phase: TalkPhase;
  view?: TalkView | undefined;
  notices?: readonly TalkNotice[] | undefined;
  /** 書けない間の案内（PC がまだ など）。在れば欄は書けない */
  off?: string | undefined;
  /** 見るだけ・権限なし。在れば書く欄の代わりにこの 1 行を出す */
  readOnly?: string | undefined;
  /** 動いている間に書いた言葉を受けられるか（受けられる所だけ、動いている間も送れる） */
  queues?: boolean | undefined;
  /** 書きかけの字を画面が持つとき。渡さなければ欄が持つ */
  draft?: TalkDraft | undefined;
  /** 答えを返すと、送り始めに欄を空にし、送れなければ字と資料を戻す。何も返さなければ字の始末は画面がする（draft と組で使う） */
  onSend: (text: string, extra: TalkSendExtra) => Promise<TalkSendResult> | void;
  onStop?: (() => void) | undefined;
  /** 送れなかった言葉をもう一度送る */
  onRetry?: ((id: string) => void) | undefined;
  /** 返事をもう一度作る */
  onAgain?: ((id: string, extra: Pick<TalkSendExtra, "seeing">) => void) | undefined;
  /** 自分の言葉を書き直して送る。seeing は「見ている物」を添えるか（書く欄と同じ印） */
  onEdit?: ((id: string, text: string, extra: Pick<TalkSendExtra, "seeing">) => void) | undefined;
  onAnswer?: ((id: string, answer: TalkAnswer) => void) | undefined;
  /** 会話に付いた資料を開く（K-2066） */
  onOpenFile?: ((id: string) => void) | undefined;
  /** 前のやりとり。more が偽なら出さない。ボタンを押すか、人が上の端まで送ると読む */
  older?: TalkOlder | undefined;
}

export interface TalkOption {
  id: string;
  label: string;
  note?: string | undefined;
  /** 選ぶ前に確かめる（全部許可）。題と注意 */
  confirm?: { title: string; caution: string; ok: string } | undefined;
}
export interface TalkChoice {
  value: string;
  options: readonly TalkOption[];
  onPick: (id: string) => void;
  /** 書けない間も選べる（選び直すと書けるようになる所だけ：PC の要らない AI に替える など） */
  whileOff?: boolean | undefined;
}
export interface TalkFileRule {
  /** 付けられる種類（拡張子。空なら何でも） */
  accept: readonly string[];
  maxBytes: number;
  maxCount: number;
  /** 付けられない種類（拡張子。頭の点は在っても無くてもよい） */
  blocked?: readonly string[] | undefined;
  /** あと付けられる合計の量（バイト）。無ければ上限なし */
  room?: number | null | undefined;
}
export type TalkUploadResult = { ok: true; id: string } | { ok: false; reason: string; retry: boolean };
export interface TalkUploadCtl {
  /** 取り消した・画面を離れた */
  signal: AbortSignal;
  /** 置き終えた割合（0〜1）。分けて送る大きい物だけ届く */
  onProgress: (rate: number) => void;
}
export interface TalkAttach {
  rule?: Partial<TalkFileRule>;
  /** 選んだ時に、その時の決まり（大きさ・数・種類・残りの量）を読む。読めなければ null（付けずに、もう一度選んでもらう） */
  readRule?: (() => Promise<Partial<TalkFileRule> | null>) | undefined;
  upload: (file: File, ctl: TalkUploadCtl) => Promise<TalkUploadResult>;
}

/** その場所で使える働き。渡さない物は出さない（押せない形で並べない） */
export interface TalkTools {
  attach?: TalkAttach | undefined;
  /** 声で入力（使えないブラウザでは出ない） */
  voice?: boolean | undefined;
  /** 許可のしかた */
  mode?: TalkChoice | undefined;
  model?: TalkChoice | undefined;
  /** 考える強さ */
  effort?: TalkChoice | undefined;
  /** @ で指す相手。onOpen は初めて開いた時に読むため */
  people?: { items: readonly { name: string; label: string }[]; onOpen?: () => void } | undefined;
}
