"use client";
// 「今日やること」の本文（K-2037）。チケットの画面（/tickets）の見出しとタブの下に置く。見た目だけ（口を呼ばない）。
//   上から：日の切り替えと、その時の主な押す物 1 つ → 申し送り（畳んだ 1 行・在る時だけ）→ 表 → 小さい行（会話をまとめる・残りを整理する）→ 例外へのリンク。
//   朝＝今日やるチケットを選んで確定する／日中＝終わりの印を付ける／夕方＝残りの行き先を決めて締める。1 度に 1 つの事だけを聞く
import type { Route } from "next";
import { Bot } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";
import { Button, Callout, DateField, Section } from "@/components/k";
import { Bar, Note, Text } from "@/features/V2/parts";
import type { LetterData, LoadData, TodayParts, TodaySection } from "./today-data";
import { TodayTable, type OpenTicket } from "./today-table";
import { nextDay } from "./today-text";
import type { Move, TodayMode } from "./today-types";
import "./today.css";

/** 押す物の受け口 */
export interface TodayActs {
  onDay: (ymd: string) => void;
  onCommit: () => void;
  /** 朝の計画を直す・直すのをやめる */
  onFix: () => void;
  onStop: () => void;
  onCapacity: () => void;
  onPick: (id: string, on: boolean) => void;
  onDone: (id: string, on: boolean) => void;
  onTomorrow: (id: string) => void;
  onHandover: (id: string) => void;
  onMove: (id: string, to: Move) => void;
  onTidy: () => void;
  onClose: () => void;
  onDigest: () => void;
  onOpen: OpenTicket;
}
export interface TodayViewProps {
  aiName: string;
  day: { value: string; today: string };
  mode: TodayMode;
  /** 確定した後に直している（［やめる］を出す） */
  editing: boolean;
  parts: TodayParts;
  sections: readonly TodaySection[];
  picked: readonly string[];
  /** 例外の見え方へのリンク（0 件の物は渡さない） */
  links: readonly { key: string; label: string; href: string }[];
  openNumber: string | null;
  busy: boolean;
  acts: TodayActs;
}

/** 日の切り替え：今日・明日・日を選ぶ */
function DayPick({ day, onDay }: { day: TodayViewProps["day"]; onDay: (ymd: string) => void }) {
  const tomorrow = nextDay(day.today);
  const quick = [
    { ymd: day.today, label: "今日" },
    { ymd: tomorrow, label: "明日" },
  ];
  return (
    <div className="k-today-day" role="group" aria-label="いつの分を出すか">
      {quick.map((q) => (
        <Button
          key={q.label}
          variant={day.value === q.ymd ? "outlined" : "ghost"}
          size="sm"
          aria-pressed={day.value === q.ymd}
          onClick={() => onDay(q.ymd)}
        >
          {q.label}
        </Button>
      ))}
      <DateField
        label="日を選ぶ"
        name="today-day"
        value={day.value}
        today={day.today}
        onChange={(ymd) => {
          if (ymd) onDay(ymd);
        }}
      />
    </div>
  );
}

/** その時の主な押す物：朝＝今日を確定する・夕方＝今日を締める・日中＝朝の計画の 1 行と［直す］ */
function MainAct({ p }: { p: TodayViewProps }) {
  const { acts, busy, parts } = p;
  const stop = (
    <Button variant="ghost" size="sm" disabled={busy} onClick={acts.onStop}>
      やめる
    </Button>
  );
  if (p.mode === "morning")
    return (
      <>
        {p.editing ? stop : null}
        <Button disabled={busy} onClick={acts.onCommit}>
          {p.day.value === p.day.today ? "今日を確定する" : "この日を確定する"}
        </Button>
      </>
    );
  if (p.mode === "evening")
    return (
      <>
        {stop}
        <Button disabled={busy} onClick={acts.onClose}>
          今日を締める
        </Button>
      </>
    );
  return (
    <>
      {parts.plan ? <Note>{parts.plan}</Note> : null}
      {parts.fixable ? (
        <Button variant="ghost" size="sm" onClick={acts.onFix}>
          直す
        </Button>
      ) : null}
    </>
  );
}

/** 申し送り（畳んだ形）：まず何をするかの 1 行。開くと全文 */
function LetterFold({ aiName, h }: { aiName: string; h: LetterData }) {
  return (
    <details className="k-today-letter">
      <summary>
        <Bot aria-hidden="true" size={16} />
        <span>{`${aiName} · 申し送り`}</span>
        <strong>{h.lead}</strong>
      </summary>
      <Note>{h.at}</Note>
      <Text>{h.text}</Text>
    </details>
  );
}

function Load({ d, busy, acts }: { d: LoadData; busy: boolean; acts: TodayActs }) {
  const { suggest } = d;
  return (
    <div className="k-today-load">
      <Bar
        left={<Text>{d.text}</Text>}
        right={
          <>
            {suggest ? (
              <Button variant="ghost" size="sm" onClick={() => acts.onPick(suggest.ticketId, true)}>
                {suggest.label}
              </Button>
            ) : null}
            <Button variant="ghost" size="sm" disabled={busy} onClick={acts.onCapacity}>
              使える時間を変える
            </Button>
          </>
        }
      />
      {d.notes.map((n) => (
        <Note key={n}>{n}</Note>
      ))}
    </div>
  );
}

/** 表の下の小さい 1 行：何の事か（太字）と補足 → 右に押す物 */
function AfterRow(p: { title: string; text: string; act: string; busy: boolean; onAct: () => void }) {
  return (
    <Bar
      left={
        <Note>
          <strong>{p.title}</strong> {p.text}
        </Note>
      }
      right={
        <Button variant="ghost" size="sm" disabled={p.busy} onClick={p.onAct}>
          {p.act}
        </Button>
      }
    />
  );
}
const TIDY_TEXT = "残ったチケットを、明日へ送るか今日から外すか決めます";
const DROP_NOTE = "「今日から外す」を選んでも、チケットは消えません。";

function After({ p }: { p: TodayViewProps }) {
  const { digest, tidy, more } = p.parts;
  if (!digest && !tidy && !more) return null;
  return (
    <div className="k-today-after">
      {more ? <Note>{more}</Note> : null}
      {digest ? (
        <AfterRow title="昨日の会話をまとめる" text={digest} act="まとめる" busy={p.busy} onAct={p.acts.onDigest} />
      ) : null}
      {tidy ? (
        <AfterRow title="今日の終わりに" text={TIDY_TEXT} act="残りを整理する" busy={p.busy} onAct={p.acts.onTidy} />
      ) : null}
    </div>
  );
}

/** 見出しの字（選ぶ間は件数を出さない。選んだ件数は表の下の 1 行に出る） */
const headOf = (s: TodaySection): string => (s.key === "pick" ? s.title : `${s.title} ${s.count}`);

/** 本文の箱（読み終えた物・例外の見え方・まとめが同じ箱に入る） */
export function TodayStack({ children }: { children: ReactNode }) {
  return <div className="k-today">{children}</div>;
}

export function TodayView(p: TodayViewProps) {
  const { acts, parts } = p;
  return (
    <TodayStack>
      <Bar left={<DayPick day={p.day} onDay={acts.onDay} />} right={<MainAct p={p} />} />
      {parts.letter ? <LetterFold aiName={p.aiName} h={parts.letter} /> : null}
      {parts.summary ? <Callout title="今日のまとめ">{parts.summary}</Callout> : null}
      {p.sections.map((s) => (
        <Section key={s.key} title={headOf(s)}>
          <TodayTable
            section={s}
            picked={p.picked}
            busy={p.busy}
            openNumber={p.openNumber}
            onOpen={acts.onOpen}
            onPick={acts.onPick}
            onDone={acts.onDone}
            onTomorrow={acts.onTomorrow}
            onHandover={acts.onHandover}
            onMove={acts.onMove}
          />
        </Section>
      ))}
      {parts.load ? <Load d={parts.load} busy={p.busy} acts={acts} /> : null}
      {p.mode === "evening" ? <Note>{DROP_NOTE}</Note> : null}
      <After p={p} />
      {p.links.length > 0 && p.mode !== "evening" ? (
        <nav className="k-today-links" aria-label="気を付けるチケット">
          {p.links.map((l) => (
            <Link key={l.key} className="k-link" href={l.href as Route} scroll={false}>
              {l.label}
            </Link>
          ))}
        </nav>
      ) : null}
    </TodayStack>
  );
}
