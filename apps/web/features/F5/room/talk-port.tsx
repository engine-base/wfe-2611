// 分身の部屋・チケットの右・作る画面の会話（Entry の並びと書く欄の状態）を、AI と会話する 1 つの欄（components/k/talk・K-2052）の受け口に直す。
//   読む・送る・止める口は今までの画面（room-talk・ticket-talk-panel・作る画面）が持つまま。ここは値の形を替えるだけ
import { errorText } from "@/components/k";
import type { TalkChoice, TalkItem, TalkPhase, TalkPort, TalkView } from "@/components/k/talk";
import { ProposalCard } from "./proposal";
import type { ComposerMode, Entry, Msg } from "./talk";
import { AI_CHOICE_LABEL, type AiChoice } from "./use-ai-choice";

function itemOf(m: Msg): TalkItem {
  // 今の口の答えはどれも字。箱が来たら（下絵だけ）そのまま置く
  if (typeof m.body !== "string") return { kind: "card", id: m.id, node: m.body };
  const list = (m.list ?? []).map((t, i) => `${i + 1}. ${t}`).join("\n");
  const text = list ? `${m.body}\n\n${list}` : m.body;
  return m.who === "me"
    ? { kind: "me", id: m.id, text, time: m.time, above: m.passed }
    : { kind: "ai", id: m.id, text, time: m.time };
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

export interface RoomTalkInput {
  entries: readonly Entry[];
  mode: ComposerMode;
  text: string;
  onText: (text: string) => void;
  onSend: () => void;
  /** 話しかける例を押した（その字で言う）。渡さなければ欄に入れる */
  onStarter?: ((text: string) => void) | undefined;
  onStop?: (() => void) | undefined;
  stopping?: boolean | undefined;
  /** 書けない時の案内（mode が no-pc の時だけ使う） */
  offPlaceholder?: string | undefined;
  view?: TalkView | undefined;
  readOnly?: string | undefined;
  older?: TalkPort["older"];
}

export function roomPort(r: RoomTalkInput): TalkPort {
  return {
    items: roomItems(r.entries),
    // 止め終わって作業が無くなったら、すぐ次を送れる形に戻す（呼ぶ側の「止めた」の印は次に送るまで残る）
    phase: r.stopping && r.mode === "working" ? "stopping" : PHASE[r.mode],
    view: r.view,
    off: r.mode === "no-pc" ? (r.offPlaceholder ?? "PC をつなぐと話せます") : undefined,
    readOnly: r.readOnly,
    // 字は画面が持つ（断られても消えない・枠切れで移る前に残せる）
    draft: { text: r.text, onText: r.onText },
    onSend: (text) => {
      if (text === r.text.trim()) return r.onSend();
      return (r.onStarter ?? r.onText)(text);
    },
    onStop: r.onStop,
    older: r.older,
  };
}

/** 読みの様子 → 会話の場所の形。gone は 404 の時の字（場所ごとに違う） */
export function roomView(r: { pending: boolean; status: number | null; gone: string; onRetry: () => void }): TalkView {
  if (r.pending) return { kind: "loading" };
  if (r.status === null) return { kind: "ready" };
  if (r.status === 404) return { kind: "stop", title: r.gone };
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
