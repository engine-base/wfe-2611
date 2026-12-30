"use client";
// 作る画面の右の AI との会話（K-767・D-153.17）。外枠の右のパネル（components/k/ai-dock・K-2062）の会話の欄の代わりに置く。
//   作り方「AI と話して作る」（道 how=ai）を選ぶか、サブヘッダーのボタンでパネルを開くと出る。閉じると how=ai を外す。
//   欄を埋める道具は会話の種類（draft）ごとに決まっているので、ほかの画面の会話とは別の 1 本
//   言うたびに欄の今の中身と、前に渡したときから人が直した欄を渡す（use-draft-talk）。「見たもの」は出さない（D-153.34）。
//   PC がまだ（getMyClone の pc.state が none）なら PC の案内・書く欄は書けず、例は出さない（左の欄はそのまま書ける）。
//   作る権限が無い（E-TALK-062・D-153.35）なら正本の文・書く欄は書けず、例は出さない
//   AI の案のカード（K-777）：［全部使う］［選んで使う］で onApply に新しい欄の値を渡す（口は呼ばない）。使った結果はここが覚える
//   （読み直しでもそのまま）。覚えていない案（開き直し）は、欄の今の中身と案を比べて出す。後から別のカードを使ったら、前に使ったカードの行は欄の字と比べ直す
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { Button, Callout } from "@/components/k";
import { AiDockOwn, useAiDockState } from "@/components/k/ai-dock-fill";
import { openFileFrom } from "@/components/ai/open-file";
import { attachTool } from "@/lib/attachments";
import { CreateChat } from "./create-talk";
import { STARTERS, SEND_FAILED, type DraftNow } from "./draft-words";
import type { Proposal } from "./proposal";
import {
  applyProposal,
  keysOf,
  resultOf,
  type ProposalForm,
  type ProposalInput,
  type ProposalKey,
  type ProposalOutcome,
} from "./proposal-apply";
import type { Entry } from "./talk";
import { rereadNotice } from "./talk-port";
import { PcNone } from "./overview";
import { pcMissing, useCloneMe } from "./use-clone";
import { roomName } from "./room-words";
import { readHow, setHowAi, useHowAi, type DraftTalk } from "./use-draft-talk";

/** ［PC をつなぐ］の行き先（部屋の「話す」と同じ） */
const BRIDGE_HREF = "/setup/bridge";
const SCREEN = "tickets";
/** 付ける・開く（K-2066） */
const TOOLS = { attach: attachTool(SCREEN) };
const OPEN_FILE = openFileFrom(SCREEN);

/** 作り方の並びの「AI と話して作る」（作る面の頭・今のとき aria-current） */
export function AiHowButton(): ReactNode {
  const on = useHowAi();
  return (
    <button type="button" aria-current={on ? "true" : undefined} onClick={() => setHowAi(true)}>
      AI と話して作る
    </button>
  );
}

/** 作り方の並びの「自分で書く」（押すと how=ai を外す） */
export function SelfHowButton(): ReactNode {
  const on = useHowAi();
  return (
    <button type="button" aria-current={on ? undefined : "true"} onClick={() => setHowAi(false)}>
      自分で書く
    </button>
  );
}

function Notice({ talk }: { talk: DraftTalk }): ReactNode {
  const b = talk.block;
  if (!b) return null;
  if (b.kind === "no-pc") return <PcNone href={BRIDGE_HREF} />;
  if (b.kind === "failed")
    return (
      <Callout tone="danger" title={SEND_FAILED.title}>
        {SEND_FAILED.body}
      </Callout>
    );
  if (b.kind === "gone")
    return (
      <Callout tone="warn" title={b.text}>
        <Button variant="outlined" size="sm" onClick={talk.restart}>
          新しく話す
        </Button>
      </Callout>
    );
  if (b.kind === "file") return <Callout tone="danger">{b.text}</Callout>;
  if (b.kind === "locked") return <Callout tone="warn">{b.text}</Callout>;
  return <p className="k-room-note">{b.text}</p>;
}

/** 案を欄に入れたときに作る面へ渡す物：入れた後の欄の値と、入れた欄 */
export type ApplyProposal = (next: ProposalForm, keys: readonly ProposalKey[]) => void;

/** 使った後の形（選んだ欄は入った・ほかは使っていない） */
function usedOutcome(p: ProposalInput, keys: readonly ProposalKey[]): ProposalOutcome {
  const all = keysOf(p);
  const results = Object.fromEntries(all.map((k) => [k, keys.includes(k) ? "in" : "skipped"] as const));
  return { mode: all.every((k) => keys.includes(k)) ? "all" : "some", results };
}

/** 前に使ったカードを、欄の今の中身と比べ直す（使ったカードなので、どれも違っても「使っていません」の形のまま） */
function recheck(form: ProposalForm, p: ProposalInput): ProposalOutcome {
  const r = resultOf(form, p);
  return { mode: r.mode === "all" ? "all" : "some", results: r.results };
}

/** カードの行に、使った結果と押したときの動きを足す */
function withOutcome(p: Proposal, o: ProposalOutcome, use: (keys: ProposalKey[]) => void): Proposal {
  const items = p.items.map((it) => {
    const r = o.results[it.key as ProposalKey];
    return r ? { ...it, result: r } : it;
  });
  if (o.mode !== "open") return { ...p, mode: o.mode, items };
  const keys = keysOf(p.input ?? {});
  return { ...p, mode: "open", items, onAll: () => use(keys), onPick: (k) => use(k as ProposalKey[]) };
}

/** 会話の行のうち案のカードに、使った結果（覚えている物・無ければ欄の今の中身と比べた物）と動きを足す */
function useProposalCards(
  entries: readonly Entry[],
  draft: () => DraftNow,
  onApply: ApplyProposal | undefined,
): readonly Entry[] {
  const [used, setUsed] = useState<Readonly<Record<string, ProposalOutcome>>>({});
  const use = useCallback(
    (id: string, input: ProposalInput, keys: readonly ProposalKey[]) => {
      if (!onApply || keys.length === 0) return;
      const next = applyProposal(draft(), input, keys);
      onApply(next, keys);
      setUsed((cur) => {
        const out: Record<string, ProposalOutcome> = {};
        for (const [k, o] of Object.entries(cur)) {
          const other = entries.find((e) => e.kind === "proposal" && e.proposal.id === k);
          out[k] = other?.kind === "proposal" && other.proposal.input ? recheck(next, other.proposal.input) : o;
        }
        out[id] = usedOutcome(input, keys);
        return out;
      });
    },
    [draft, entries, onApply],
  );
  if (!onApply) return entries;
  const form = draft();
  return entries.map((e) => {
    if (e.kind !== "proposal" || !e.proposal.input || !e.proposal.id) return e;
    const { id, input } = e.proposal;
    const o = used[id] ?? resultOf(form, input);
    return { ...e, proposal: withOutcome(e.proposal, o, (keys) => use(id, input, keys)) };
  });
}

export function CreateTalkAside({
  talk,
  draft,
  onApply,
}: {
  talk: DraftTalk;
  draft: () => DraftNow;
  /** AI の案を欄に入れる（K-777）。渡さなければカードは押せない形 */
  onApply?: ApplyProposal;
}): ReactNode {
  const me = useCloneMe();
  const noPc = pcMissing(me.data?.pc);
  const locked = talk.block?.kind === "locked";
  // この会話ではもう話せない（［新しく話す］を待つ）間は、「もう一度」を出さない
  const gone = talk.block?.kind === "gone";
  const entries = useProposalCards(talk.entries, draft, onApply);
  return (
    <CreateChat
      name={roomName(me.data)}
      entries={entries}
      starters={STARTERS}
      noPc={noPc}
      locked={locked}
      notice={noPc && !talk.block ? <PcNone href={BRIDGE_HREF} /> : <Notice talk={talk} />}
      composer={{
        text: talk.text,
        mode: talk.mode,
        label: `${roomName(me.data)} に話す`,
        stopping: talk.stopping,
      }}
      onText={talk.setText}
      onSend={(extra) => talk.send(talk.text, draft(), { files: (extra?.files ?? []).map((f) => f.id) })}
      onOpenFile={OPEN_FILE}
      tools={TOOLS}
      onStop={() => void talk.stop()}
      {...(gone ? {} : { onStarter: (words: string) => void talk.send(words, draft(), { picked: true }) })}
      notices={talk.stale ? [rereadNotice(talk.reread)] : []}
      docked
    />
  );
}

/** 作り方「AI と話して作る」（道 how=ai）と、右のパネルの開け閉めをそろえる：選べば開き、「自分で書く」に戻すか × で閉じれば how=ai を外す */
function useHowWithDock(): boolean {
  const how = useHowAi();
  const dock = useAiDockState();
  const show = dock?.show;
  const hide = dock?.hide;
  const open = dock?.open ?? false;
  const wasHow = useRef(false);
  const wasOpen = useRef(open);
  useEffect(() => {
    if (how === wasHow.current || !show || !hide) return;
    wasHow.current = how;
    if (how) show("ai");
    else hide();
  }, [how, show, hide]);
  useEffect(() => {
    if (open === wasOpen.current) return;
    wasOpen.current = open;
    if (open !== readHow()) setHowAi(open);
  }, [open]);
  return open;
}

/** 欄（children）と、右のパネルに置く作る会話（K-2062）。パネルを開くまで会話は描かない */
export function CreateTalkFrame({
  talk,
  draft,
  onApply,
  children,
}: {
  talk: DraftTalk;
  draft: () => DraftNow;
  /** AI の案を欄に入れる（K-777） */
  onApply?: ApplyProposal;
  children: ReactNode;
}): ReactNode {
  const open = useHowWithDock();
  return (
    <>
      {children}
      <AiDockOwn>
        {open ? <CreateTalkAside talk={talk} draft={draft} {...(onApply ? { onApply } : {})} /> : null}
      </AiDockOwn>
    </>
  );
}
