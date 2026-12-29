"use client";
// 自分のAIとの会話を出す場所は、どこもこれ 1 つ（D-103・D-104）。欄は AI と会話する 1 つの部品 AiTalk（components/k/talk・D-208）。
// 使う場所：はじめの設定の聞き取り（/onboard/interview）・たたき台を確かめる（/onboard/draft）・右パネル（components/ai/panel.tsx）。
// 場所ごとに変わるのは、あいさつ・入力欄の見本・自分のAI に添える文脈（どこで話しかけたか）だけ。
// ここが足すのは、PC の会話だけにある物：最初の吹き出しと選択肢・成果物・引用・許可の一言・記憶に使わない・会話ごとの書きかけ。
// つながっていない・PC が閉じている の出し方は talk-port.tsx（画面ごとに書かない：L-008）。
// 検査：scripts/ci/chat_one.mjs が、会話の書く欄や useAgent を別に作ったら赤にする。
import "./chat.css";
import { useQuery } from "@tanstack/react-query";
import { useMemo, useRef, useState, type KeyboardEvent, type SyntheticEvent } from "react";
import { toast } from "sonner";
import { Button } from "@/components/k";
import { AiTalk, type TalkItem, type TalkPort, type TalkTools } from "@/components/k/talk";
import type { AgentChatModel, AgentContext } from "@/lib/agent";
import { api } from "@/lib/api";
import { MEMBER_NAMES_FRESH_MS, MENTION_MEMBER_NAMES_KEY } from "@/lib/api/member-names";
import { AskNote, questionsOf } from "./asks";
import "./agent-talk.css";
import { ExportContext, type ExportFn } from "./markdown";
import { MemoryLine } from "./memory-toggle";
import { EFFORTS, MODELS, modelName } from "./models";
import { useTalkArtifacts } from "./talk-artifacts";
import { useAgentTalk } from "./talk-port";
import { itemAt, useQuote } from "./talk-quote";
import { useAgentDraft } from "./use-agent-draft";

export interface AgentChatProps {
  chat: AgentChatModel;
  opening?: string;
  /** あいさつを自分のAI の最初の返事として出す（選択肢はそのすぐ下）。無ければ始める前の案内に出す */
  openingAsMessage?: boolean;
  /** 最初の返事に付く短い選択肢（押すとその文で答える）。最後に「その他（自分で書く）」が付き、押すと書く欄へ */
  openingOptions?: readonly string[];
  placeholder?: string;
  context?: AgentContext;
  /** 送れた後（選択肢・書き直しでも同じ） */
  onSaid?: () => void;
  /** 右パネル（成果物を開いても、会話の場所を詰めない） */
  compact?: boolean;
  aiName?: string;
  /** 聞くことだけの人（§26） */
  askOnly?: boolean;
}

const onboarding = (c: AgentContext | undefined): boolean => (c?.screen ?? "").startsWith("onboard");
/** 「見ている：…」に出す字。はじめの設定では、確かめている物がある時だけ */
function seeingOf(c: AgentContext | undefined): string | undefined {
  if (!c) return undefined;
  if (onboarding(c)) return c.selected;
  const screen = c.screen_name ?? c.screen;
  return c.selected ? `${screen}：${c.selected}` : screen;
}

/** @ で指す相手：人・AI社員。初めて開いた時に読む */
function usePeople(): NonNullable<TalkTools["people"]> {
  const [open, setOpen] = useState(false);
  const members = useQuery({
    queryKey: MENTION_MEMBER_NAMES_KEY,
    queryFn: () => api.list<{ id: string; display_name?: string; kind_id?: string }>("members", { limit: 200 }),
    enabled: open,
    staleTime: MEMBER_NAMES_FRESH_MS,
  });
  const items = (members.data?.data ?? []).flatMap((m) =>
    m.display_name ? [{ name: m.display_name, label: m.kind_id === "ai" ? "AI社員" : "人" }] : [],
  );
  return { items, onOpen: () => setOpen(true) };
}

function OpeningPicks({ options, port, write }: { options: readonly string[]; port: TalkPort; write: () => void }) {
  return (
    <div className="k-agent-under k-agent-picks" role="group" aria-label="答えの候補">
      {options.map((o) => (
        <Button
          key={o}
          size="sm"
          variant="outlined"
          disabled={port.phase !== "idle"}
          onClick={() => void port.onSend(o, { files: [], seeing: true })}
        >
          {o}
        </Button>
      ))}
      <Button size="sm" variant="ghost" onClick={write}>
        その他（自分で書く）
      </Button>
    </div>
  );
}

/** モデルの箱は数字で選べる（1＝いちばん上のモデル・Claude と同じ） */
function pickByNumber(e: KeyboardEvent<HTMLElement>): void {
  if (!/^[1-9]$/.test(e.key) || !(e.target instanceof Element)) return;
  const box = e.target.closest('[role="listbox"][aria-label="モデル"]');
  // 0 番目は「PC の設定」
  const hit = box?.querySelectorAll<HTMLElement>('[role="option"]')[Number(e.key)];
  if (!hit) return;
  e.preventDefault();
  hit.click();
}

export function AgentChat({
  chat,
  opening,
  openingAsMessage = false,
  openingOptions = [],
  placeholder = "聞く・頼む・相談する",
  context,
  onSaid,
  compact = false,
  aiName = "自分のAI",
  askOnly = false,
}: AgentChatProps) {
  const { state, bridge, agent } = chat;
  const root = useRef<HTMLDivElement>(null);
  const { draft, onKeyDown } = useAgentDraft(agent);
  const arts = useTalkArtifacts(agent);
  const people = usePeople();
  const [note, setNote] = useState("");
  const [tries, setTries] = useState(0);
  const seeing = seeingOf(context);

  // 引用は並びの行を読んで決まり、送る時に受け口が使う（並びは受け口が作るので、行は最後に描いた物を見る）
  const drawn = useRef<readonly TalkItem[]>([]);
  const quoting = useQuote(drawn);
  const talk = useAgentTalk(chat, {
    aiName,
    context,
    unsee: seeing === undefined ? "selected" : "all",
    quote: quoting.quote,
    note,
    tries,
    askOnly,
    under: arts.under,
    takeQuote: quoting.take,
    onSaid,
    // 届かなかった時は一言を残し、問いをもう一度押せる形に戻す
    onAnswered: (ok) => {
      if (ok) setNote("");
      setTries((n) => n + 1);
    },
    lists: { models: MODELS, efforts: EFFORTS, using: modelName(bridge?.cli_model) },
    people,
  });

  const messages = agent.state?.messages ?? [];
  const first =
    openingAsMessage &&
    opening !== undefined &&
    !agent.loading &&
    state !== "loading" &&
    state !== "nb" &&
    messages.length === 0 &&
    !agent.state?.work;
  const write = () => root.current?.querySelector<HTMLTextAreaElement>(".k-aitalk-write textarea")?.focus();
  const head: TalkItem[] = first
    ? [
        { kind: "ai", id: "opening", text: opening },
        ...(openingOptions.length
          ? [
              {
                kind: "card" as const,
                id: "opening-picks",
                node: <OpeningPicks options={openingOptions} port={talk.port} write={write} />,
              },
            ]
          : []),
      ]
    : [];
  const port: TalkPort = { ...talk.port, items: [...head, ...talk.port.items], draft };
  drawn.current = port.items;

  // 表・コードの「書き出す」は、押した返事に結ぶ。返事の書式の部品は行を知らないので、押した所の行から読む
  const pressed = useRef<TalkItem | null>(null);
  const press = (e: SyntheticEvent) => {
    pressed.current = itemAt(e.target instanceof Element ? e.target : null, port.items);
  };
  const { exportFrom } = arts;
  const exportHere = useMemo<ExportFn>(
    () => (text, format) => {
      const m = pressed.current;
      if (m?.kind !== "ai" || m.live || m.id === "opening") {
        toast("返事が終わると書き出せます");
        return;
      }
      exportFrom(m.id)(text, format);
    },
    [exportFrom],
  );

  const asking = agent.state?.asking;
  const permitting = asking !== null && asking !== undefined && questionsOf(asking) === null;
  const remembers = !onboarding(context) && !!agent.conversationId && !!agent.state?.conversation;
  const replied = messages.at(-1)?.who === "ai" && !agent.working;
  return (
    <div
      ref={root}
      className="k-agent-talk"
      data-chat-state={state}
      data-art={arts.open && !compact ? "" : undefined}
      onClickCapture={press}
      onMouseUp={quoting.onSelect}
      onKeyUp={quoting.onSelect}
      onKeyDownCapture={(e) => {
        pickByNumber(e);
        onKeyDown(e);
      }}
    >
      <ExportContext.Provider value={exportHere}>
        <AiTalk
          port={port}
          tools={talk.tools}
          label={`${aiName} に話す`}
          placeholder={agent.running ? "動いている間に書いたことは、次の区切りで伝えます" : placeholder}
          start={
            // PC がまだの間は話せないので、話しかける案内を出さない（つなぐ道は書く欄の上の知らせ）
            state === "nb"
              ? { title: "PC をつなぐと、ここで話せます" }
              : { title: "何から始めますか？", ...(opening ? { text: opening } : {}) }
          }
          {...(seeing ? { seeing } : {})}
          {...(remembers ? { head: <MemoryLine agent={agent} /> } : {})}
          {...(quoting.pop || quoting.chip || permitting
            ? {
                notice: (
                  <>
                    {quoting.pop}
                    {quoting.chip}
                    {permitting ? <AskNote value={note} onChange={setNote} /> : null}
                  </>
                ),
              }
            : {})}
        />
      </ExportContext.Provider>
      {/* 返事の後ろに成果物の行が付くので、返事が届いた事はここで読み上げる */}
      <p className="sr-only" role="status">
        {replied ? "返事が届きました" : ""}
      </p>
      {arts.dock}
    </div>
  );
}
