"use client";
// AI と会話する欄（K-2052・本人の言葉 2026-12-29「1つにそろえて」）。会話を出す所はどこもこの 1 つ。
//   場所ごとに違うのは props だけ：頭の字（head）・見ている物（seeing）・待ちの文（placeholder）・始める前の案内（start）・使える働き（tools）。
//   値と動きは受け口（port・model.ts）から来る。読む・書く口はここから呼ばない
import { ArrowDown } from "lucide-react";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Button } from "../button";
import { Callout } from "../notice";
import { Loading } from "../states";
import { TalkComposer } from "./composer";
import { useNarrow, useStick } from "./hooks";
import type { TalkAct, TalkNotice, TalkPort, TalkTools, TalkView } from "./model";
import { TalkThread, type RowActs } from "./thread";
import "./talk.css";

export interface TalkStart {
  title: string;
  text?: string;
  /** 押すとそのまま送る言葉の例 */
  picks?: readonly string[];
}
export interface AiTalkProps {
  port: TalkPort;
  /** 書く欄の名前（「高本のAI に話す」） */
  label: string;
  placeholder?: string;
  /** 会話の上の 1 行 */
  head?: ReactNode;
  seeing?: string;
  /** 見ている物をいつも添える所。札に × を出さない */
  seeingFixed?: boolean;
  start: TalkStart;
  tools?: TalkTools;
  /** 画面がもう持っている知らせの箱（書く欄の上）。新しく作る知らせは port.notices に渡す */
  notice?: ReactNode;
}

const NO_TOOLS: TalkTools = {};

function ActLink({ act }: { act: TalkAct }) {
  if (act.href)
    return (
      <a className="k-btn" data-variant="outlined" data-size="sm" href={act.href}>
        {act.label}
      </a>
    );
  return (
    <Button size="sm" variant="outlined" {...(act.onClick ? { onClick: act.onClick } : {})}>
      {act.label}
    </Button>
  );
}

function Stopped({ view }: { view: Extract<TalkView, { kind: "stop" }> }) {
  return (
    <div className="k-aitalk-start-box" role="alert">
      <h2>{view.title}</h2>
      {view.text ? <p>{view.text}</p> : null}
      {view.act ? <ActLink act={view.act} /> : null}
    </div>
  );
}

function StartBox({ start, port, see }: { start: TalkStart; port: TalkPort; see: boolean }) {
  const can = port.off === undefined && port.readOnly === undefined && port.phase === "idle";
  return (
    <div className="k-aitalk-start-box">
      <h2>{start.title}</h2>
      {start.text ? <p>{start.text}</p> : null}
      {start.picks?.length && can ? (
        <ul aria-label="話しかける例">
          {start.picks.map((t) => (
            <li key={t}>
              <Button size="sm" variant="outlined" onClick={() => void port.onSend(t, { files: [], seeing: see })}>
                {t}
              </Button>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}

function Notices({ notices }: { notices: readonly TalkNotice[] }) {
  return notices.map((n) => (
    <Callout key={n.id} tone={n.tone} {...(n.title ? { title: n.title } : {})}>
      <div className="k-aitalk-notice">
        <div>{n.text}</div>
        {n.act ? <ActLink act={n.act} /> : null}
      </div>
    </Callout>
  ));
}

/** 行に渡す動き。画面が関数を毎回作り直しても行を描き直さないよう、在る無しだけを見て、呼ぶ時に今の物を使う */
function useActs(port: TalkPort, see: boolean): RowActs {
  const now = useRef(port);
  now.current = port;
  const seeing = useRef(see);
  seeing.current = see;
  const [retry, again, edit, answer, open] = [
    port.onRetry,
    port.onAgain,
    port.onEdit,
    port.onAnswer,
    port.onOpenFile,
  ].map(Boolean);
  return useMemo(
    (): RowActs => ({
      onRetry: retry ? (id) => now.current.onRetry?.(id) : undefined,
      onAgain: again ? (id) => now.current.onAgain?.(id, { seeing: seeing.current }) : undefined,
      onEdit: edit ? (id, text) => now.current.onEdit?.(id, text, { seeing: seeing.current }) : undefined,
      onAnswer: answer ? (id, a) => now.current.onAnswer?.(id, a) : undefined,
      onOpenFile: open ? (id) => now.current.onOpenFile?.(id) : undefined,
    }),
    [retry, again, edit, answer, open],
  );
}

export function AiTalk({
  port,
  label,
  placeholder = label,
  head,
  seeing,
  seeingFixed = false,
  start,
  tools = NO_TOOLS,
  notice,
}: AiTalkProps) {
  const root = useRef<HTMLDivElement>(null);
  const narrow = useNarrow(root);
  const view = port.view ?? { kind: "ready" };
  const stick = useStick(port.items, view.kind === "ready" ? port.older : undefined);
  // × で外した印は 1 つ：書く欄・始める前の例・書き直しのどれで送っても同じ物を見る
  const [kept, setKept] = useState(true);
  useEffect(() => setKept(true), [seeing]);
  const see = seeingFixed || kept;
  const acts = useActs(port, see);
  const empty = port.items.length === 0;
  const { older } = port;
  return (
    <div ref={root} className="k-aitalk" role="region" aria-label="AI と話す" data-narrow={narrow || undefined}>
      {head ? <div className="k-aitalk-head">{head}</div> : null}
      <div
        ref={stick.box}
        className="k-aitalk-flow"
        onScroll={stick.onScroll}
        // 会話だけが流れる箱なので、キーボードでも送れるように焦点を受ける
        tabIndex={0}
        role="group"
        aria-label="会話の流れ"
        data-empty={view.kind === "stop" || (view.kind === "ready" && empty) || undefined}
      >
        <div ref={stick.inner} className="k-aitalk-inner" data-loading={view.kind === "loading" || undefined}>
          {view.kind === "loading" ? <Loading place="flow" label="会話を読み込んでいます…" /> : null}
          {view.kind === "stop" ? <Stopped view={view} /> : null}
          {view.kind === "ready" && older?.more ? (
            <Button size="sm" variant="ghost" loading={older.busy} onClick={older.onLoad}>
              {older.failed ? "読めませんでした。もう一度読む" : "前のやりとりを読む"}
            </Button>
          ) : null}
          {view.kind === "ready" && empty ? <StartBox start={start} port={port} see={see} /> : null}
          {view.kind === "ready" && !empty ? <TalkThread items={port.items} phase={port.phase} acts={acts} /> : null}
        </div>
      </div>
      <div className="k-aitalk-foot">
        {stick.away && view.kind === "ready" && !empty ? (
          <button type="button" className="k-aitalk-down" data-fresh={stick.fresh || undefined} onClick={stick.down}>
            <ArrowDown size={16} aria-hidden="true" />
            {stick.fresh ? "新しい返事があります" : "いちばん下へ"}
          </button>
        ) : null}
        {/* 知らせが重なっても書く欄を押し出さないよう、この箱の中だけで流す（空なら箱ごと消える） */}
        <div className="k-aitalk-notes">
          {notice}
          <Notices notices={port.notices ?? []} />
        </div>
        {port.readOnly ? (
          <p className="k-aitalk-readonly">{port.readOnly}</p>
        ) : view.kind === "stop" ? null : (
          <TalkComposer
            port={port}
            tools={tools}
            narrow={narrow}
            label={label}
            placeholder={placeholder}
            seeing={see ? seeing : undefined}
            see={see}
            onUnsee={seeingFixed ? undefined : () => setKept(false)}
          />
        )}
      </div>
    </div>
  );
}
