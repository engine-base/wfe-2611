// 分身の部屋・チケットの右・作る画面の会話（Entry の並びと書く欄の状態）を、AI と会話する 1 つの欄（components/k/talk・K-2052）の受け口に直す。
//   読む・送る・止める口は今までの画面（use-room-talk・作る画面）が持つまま。ここは値の形を替えるだけ
import { errorText } from "@/components/k";
import type { TalkChoice, TalkItem, TalkNotice, TalkPhase, TalkPort, TalkView } from "@/components/k/talk";
import { askedBefore } from "@/components/k/talk/rules";
import { ProposalCard } from "./proposal";
import type { ComposerMode, Entry, Msg } from "./talk";
import { AI_CHOICE_LABEL, type AiChoice } from "./use-ai-choice";

function itemOf(m: Msg): TalkItem {
  // 今の口の答えはどれも字。箱が来たら（下絵だけ）そのまま置く
  if (typeof m.body !== "string") return { kind: "card", id: m.id, node: m.body };
  const list = (m.list ?? []).map((t, i) => `${i + 1}. ${t}`).join("\n");
  const text = list ? `${m.body}\n\n${list}` : m.body;
  return m.who === "me"
    ? { kind: "me", id: m.id, text, time: m.time, above: m.passed, ...(m.files?.length ? { files: m.files } : {}) }
    : { kind: "ai", id: m.id, text, time: m.time, ...(m.cut ? { cut: m.cut } : {}) };
}

/** 会話の並び。知らせ・日付には id が無いので、すぐ前の行の id から作る（上に古い行を足しても変わらない） */
export function roomItems(entries: readonly Entry[]): TalkItem[] {
  let before = "top";
  let n = 0;
  return entries.map((e): TalkItem => {
    if (e.kind === "msg") {
      before = e.msg.id;
      n = 0;
      return itemOf(e.msg);
    }
    if (e.kind === "day") return { kind: "day", id: `day-${e.label}-${before}`, text: e.label };
    if (e.kind === "sys") return { kind: "note", id: `note-${before}-${++n}`, text: e.text };
    if (e.kind === "work") return { kind: "work", id: "live", text: e.text, ms: e.ms };
    if (e.kind === "stream") return { kind: "ai", id: "live", text: e.text, live: true };
    return {
      kind: "card",
      id: e.proposal.id ?? `card-${before}-${++n}`,
      node: <ProposalCard proposal={e.proposal} />,
    };
  });
}

const PHASE: Record<ComposerMode, TalkPhase> = {
  idle: "idle",
  sending: "sending",
  working: "running",
  "no-pc": "idle",
};

type SendExtra = Parameters<TalkPort["onSend"]>[1];
/** 「見ている物」を添えて送るか（× で外していないか）と、付けた資料（K-2066） */
export type SeeingMark = Pick<SendExtra, "seeing"> & Partial<Pick<SendExtra, "files">>;

export interface RoomTalkInput {
  entries: readonly Entry[];
  mode: ComposerMode;
  text: string;
  onText: (text: string) => void;
  /** 送れたかを返すと、断られた時に付けた資料が欄に戻る */
  onSend: (extra?: SeeingMark) => Promise<boolean> | void;
  /** 会話に付いた資料を開く（K-2066） */
  onOpenFile?: ((id: string) => void) | undefined;
  /** 例か、返事の「もう一度」を押した（欄の字でなく、渡した字で言う）。渡さなければ例は欄に入れ、「もう一度」は出さない */
  onStarter?: ((text: string, extra?: SeeingMark) => void) | undefined;
  onStop?: (() => void) | undefined;
  stopping?: boolean | undefined;
  /** 書けない時の案内（mode が no-pc の時だけ使う） */
  offPlaceholder?: string | undefined;
  view?: TalkView | undefined;
  readOnly?: string | undefined;
  older?: TalkPort["older"];
  /** 書く欄の上の知らせ（読み直せなかった など） */
  notices?: TalkPort["notices"];
}

/** 返事の「もう一度」：その返事の前の自分の言葉を、同じ言葉で言う。話せない間と、言う言葉が無い時は出さない */
function againOf(r: RoomTalkInput, items: readonly TalkItem[]): TalkPort["onAgain"] {
  const say = r.onStarter;
  const last = items.findLast((i) => i.kind === "ai");
  if (!say || r.mode === "no-pc" || !last || askedBefore(items, last.id) === null) return undefined;
  return (id, extra) => {
    const words = askedBefore(items, id);
    if (words !== null) say(words, extra);
  };
}

export function roomPort(r: RoomTalkInput): TalkPort {
  const items = roomItems(r.entries);
  return {
    items,
    notices: r.notices,
    // 止め終わって作業が無くなったら、すぐ次を送れる形に戻す（呼ぶ側の「止めた」の印は次に送るまで残る）
    phase: r.stopping && r.mode === "working" ? "stopping" : PHASE[r.mode],
    view: r.view,
    off: r.mode === "no-pc" ? (r.offPlaceholder ?? "PC をつなぐと話せます") : undefined,
    readOnly: r.readOnly,
    // 字は画面が持つ（断られても消えない・枠切れで移る前に残せる）
    draft: { text: r.text, onText: r.onText, keeps: true },
    onSend: (text, extra) => {
      if (text === r.text.trim()) {
        const said = r.onSend(extra);
        return said ? said.then((ok) => ({ ok })) : undefined;
      }
      return r.onStarter ? r.onStarter(text, extra) : r.onText(text);
    },
    onStop: r.onStop,
    onOpenFile: r.onOpenFile,
    onAgain: againOf(r, items),
    older: r.older,
  };
}

export interface RoomRead {
  pending: boolean;
  /** 読めなかった時の状態の番号（答えが無いまま失敗した時は 0）。読めていれば null */
  status: number | null;
  /** 前に読めた会話が手元に在るか */
  has?: boolean;
  /** 404 の時の字（場所ごとに違う） */
  gone: string;
  onRetry: () => void;
  /** 404 の時の「新しく話す」（新しい会話を始められる所だけ） */
  onNew?: () => void;
}

/** 見る権限が無い・もう無い。手元に会話が在っても出さない */
const shut = (status: number | null): boolean => status === 403 || status === 404;

/** 読み直しだけが落ちた（手元の会話は出したまま、書く欄の上で知らせる） */
export const rereadFailed = (r: Pick<RoomRead, "status" | "has">): boolean =>
  r.has === true && r.status !== null && !shut(r.status);

export const rereadNotice = (onRetry: () => void): TalkNotice => ({
  id: "reread",
  tone: "warn",
  text: "読み直せませんでした。新しい返事がまだ出ていないかもしれません",
  act: { label: "もう一度", onClick: onRetry },
});

/** 読みの様子 → 会話の場所の形 */
export function roomView(r: RoomRead): TalkView {
  if (r.pending) return { kind: "loading" };
  if (r.status === null || rereadFailed(r)) return { kind: "ready" };
  if (r.status === 403)
    return {
      kind: "stop",
      title: "この会話は見られません",
      text: "見る権限がありません。要る時は管理者に頼んでください",
    };
  if (r.status === 404)
    return {
      kind: "stop",
      title: r.gone,
      ...(r.onNew
        ? { text: "消したか、あなたの会話ではありません", act: { label: "新しく話す", onClick: r.onNew } }
        : {}),
    };
  const t = errorText("E-PAGE-003");
  return { kind: "stop", title: t.title, text: t.entry.message, act: { label: "もう一度読む", onClick: r.onRetry } };
}

const AIS: readonly AiChoice[] = ["claude", "chatgpt"];
/** 送り先の AI の選び（ChatGPT と連携した人だけ。ほかの人には渡さない＝出ない） */
export function aiTool(ai: { canPick: boolean; value: AiChoice; pick: (v: AiChoice) => void }): TalkChoice | undefined {
  if (!ai.canPick) return undefined;
  return {
    value: ai.value,
    // PC がまだで書けない間も、PC の要らない AI に替えれば話せる（K-1953）
    whileOff: true,
    options: AIS.map((id) => ({ id, label: AI_CHOICE_LABEL[id] })),
    onPick: (id) => {
      const hit = AIS.find((a) => a === id);
      if (hit) ai.pick(hit);
    },
  };
}
