"use client";
// 「今日やること」の下絵の入れ物（K-2037）：本体と同じ部品（views.tsx・today-more.tsx）に仮の値を渡し、押したら次が出る形にする。口は呼ばない。
//   枠はチケットの画面と同じ（見出し「チケット」と見え方のタブ・features/F4/ticket-list）。確定・終わりの印・明日へ・締めるは、手元の値だけを替える
import { useState, type ReactNode } from "react";
import { Button, notify } from "@/components/k";
import { ListViews } from "@/features/F4/ticket-list/list-views";
import type { ListView } from "@/features/F4/ticket-list/use-ticket-list";
import "@/features/F4/ticket-list/ticket-list.css";
import "@/features/F4/ticket-list/ticket-list-fixed.css";
import { mockHref } from "@/features/V2/soon";
import { CapacityDialog, GoalDialog, HandoverDialog } from "./dialogs";
import { AI_NAME, DAY, DIGEST, NOTES, NOW, OTHER, OTHER_DAY, TODAY, queueSample } from "./sample";
import { closeMovesOf, findItem, leftOf, modeOf, partsOf, sectionsOf } from "./today-data";
import { DigestView, QueueView, TodayEmpty, TodaySetup } from "./today-more";
import { DIGEST_ACT_LABEL, digestOf, queueLinks, queueOf } from "./today-queue";
import type { Move, QueueKey, TodayDay, TodayEdit, TodayItem } from "./today-types";
import { TodayView } from "./views";

const PEOPLE = [
  { value: "tanaka", label: "田中" },
  { value: "sato", label: "佐藤" },
];
const BACK = mockHref("today");
const said = (title: string): void => void notify(title, { description: "下絵なので、中身は変わりません。" });
const openTicket = (r: { number: string }): void => said(`${r.number} のチケットの窓が、ここに重なって開きます`);

/** チケットの画面の枠（見出し・見え方のタブ・本文の箱）。view と label は今いる見え方、panes は中の箱だけが流れる本文（カンバンの下絵も使う・K-2050） */
export function TicketsFrame({
  children,
  view = "today",
  label = "今日やること",
  panes,
}: {
  children: ReactNode;
  view?: ListView;
  label?: string;
  panes?: "all";
}) {
  return (
    <div className="k-root k-list-page k-fixed">
      <header className="k-page-head k-list-head">
        <div className="k-list-head-row">
          <h1 id="tickets-title">チケット</h1>
          <span className="k-list-dim">すべてのグループ</span>
        </div>
        <ListViews view={view} />
      </header>
      <div className="k-list-body k-fixed-scroll" data-panes={panes}>
        <section className="k-list-main" aria-label={label}>
          {children}
        </section>
      </div>
    </div>
  );
}

const setDone = (d: TodayDay, id: string, done: boolean): TodayDay => ({
  ...d,
  items: d.items.map((t) => (t.id === id ? { ...t, done } : t)),
});
const without = (d: TodayDay, ids: readonly string[]): TodayDay => ({
  ...d,
  items: d.items.filter((t) => !ids.includes(t.id)),
});
function commit(d: TodayDay, picked: readonly string[]): TodayDay {
  const all: readonly TodayItem[] = [...d.items, ...d.candidates];
  return {
    ...d,
    plan: { ...d.plan, state: "committed", committed_at: NOW, candidate_count: all.length },
    items: [...d.items.filter((t) => t.done), ...all.filter((t) => !t.done && picked.includes(t.id))],
    candidates: all.filter((t) => !t.done && !picked.includes(t.id)),
  };
}
const firstPicks = (d: TodayDay): string[] =>
  (d.plan.state === "open" ? d.candidates.filter((t) => t.ai_pick) : leftOf(d)).map((t) => t.id);

/** 選んだ日の値：手元で替えている日 → 今日 → ほかの日（9/11 だけ中身が在る） */
function dayOn(date: string, own: string, mine: TodayDay): TodayDay {
  if (date === own) return mine;
  return date === TODAY ? DAY : { ...OTHER, date, items: date === OTHER_DAY ? OTHER.items : [] };
}

export function TodayFlow({ init, edit: first = null }: { init: TodayDay; edit?: TodayEdit }) {
  const [mine, setDay] = useState(init);
  const [date, setDate] = useState(init.date);
  const [edit, setEdit] = useState<TodayEdit>(first);
  const [picked, setPicked] = useState<readonly string[]>(firstPicks(init));
  const [moves, setMoves] = useState<Readonly<Record<string, Move>>>({});
  const [asking, setAsking] = useState(false);
  const [passing, setPassing] = useState<string | null>(null);
  const d = dayOn(date, init.date, mine);
  const mode = modeOf(d, edit);
  const ui = { picked, moves };
  const stop = (): void => {
    setEdit(null);
    setMoves({});
    setPicked(firstPicks(d));
  };
  const close = (): void => {
    const gone = closeMovesOf(mine, ui).map((m) => m.ticket_id);
    setDay({ ...without(mine, gone), plan: { ...mine.plan, state: "closed", closed_at: NOW } });
    setEdit(null);
  };
  return (
    <TicketsFrame>
      <TodayView
        aiName={AI_NAME}
        day={{ value: date, today: TODAY }}
        mode={mode}
        editing={edit !== null}
        parts={partsOf(d, NOTES, mode, ui)}
        sections={sectionsOf(d, mode, ui, AI_NAME)}
        picked={picked}
        links={
          d.view === "member"
            ? []
            : queueLinks(queueSample("blocked").counts).map((l) => ({ ...l, href: mockHref("today", l.key) }))
        }
        openNumber={null}
        busy={false}
        acts={{
          onDay: setDate,
          onCommit: () => {
            setDay(commit(mine, picked));
            setEdit(null);
            notify("今日やるチケットを確定しました");
          },
          onFix: () => {
            setPicked(firstPicks(mine));
            setEdit("pick");
          },
          onStop: stop,
          onCapacity: () => setAsking(true),
          onPick: (id, on) => setPicked(on ? [...picked, id] : picked.filter((x) => x !== id)),
          onDone: (id, on) => setDay(setDone(mine, id, on)),
          onTomorrow: (id) => {
            setDay(without(mine, [id]));
            notify("明日に回しました");
          },
          onHandover: setPassing,
          onMove: (id, to) => setMoves({ ...moves, [id]: to }),
          onTidy: () => setEdit("close"),
          onClose: close,
          onDigest: () => window.location.assign(mockHref("today", "digest")),
          onOpen: openTicket,
        }}
      />
      {asking ? (
        <CapacityDialog
          value={String(mine.plan.capacity_minutes ?? "")}
          onGo={(v) => {
            setDay({ ...mine, plan: { ...mine.plan, capacity_minutes: Number(v) || 0 } });
            setAsking(false);
          }}
          onClose={() => setAsking(false)}
        />
      ) : null}
      {passing ? (
        <HandoverDialog
          target={findItem(mine, passing)?.title ?? ""}
          people={PEOPLE}
          onGo={() => {
            setPassing(null);
            said("引き継ぎを頼みました");
          }}
          onClose={() => setPassing(null)}
        />
      ) : null}
    </TicketsFrame>
  );
}

/** 例外の見え方（詰まっている・引き継げる仕事・目標が決まっていないチケット） */
export function QueueFlow({ part }: { part: QueueKey }) {
  const [goalOf, setGoalOf] = useState<string | null>(null);
  const q = queueSample(part);
  const target = q.rows.find((r) => r.id === goalOf);
  return (
    <TicketsFrame>
      <QueueView
        backHref={BACK}
        data={queueOf(part, q, { today: TODAY, now: NOW, aside: null })}
        busy={false}
        openNumber={null}
        onOpen={openTicket}
        onTake={() => said("引き継ぎを申し出ました")}
        onGoal={setGoalOf}
      />
      {target ? (
        <GoalDialog
          target={`${target.number} ${target.title}`}
          choices={[
            { value: "goal", label: "あなたの受注 7件" },
            { value: "own", label: "自主目標にする", hint: "上と関係なく自分で決める" },
          ]}
          onGo={() => {
            setGoalOf(null);
            said("目標を決めました");
          }}
          onClose={() => setGoalOf(null)}
        />
      ) : null}
    </TicketsFrame>
  );
}

/** 昨日の会話のまとめ */
export function DigestFlow() {
  return (
    <TicketsFrame>
      <DigestView
        backHref={BACK}
        data={digestOf(DIGEST, "2026-09-08T22:30:00Z")}
        empty=""
        busy={false}
        onItem={(_, act) => said(`「${DIGEST_ACT_LABEL[act]}」を受けました`)}
      />
    </TicketsFrame>
  );
}

/** チケットがまだ 1 本も無い・はじめの設定の前 */
export function EmptyFlow({ setup = false }: { setup?: boolean }) {
  const create = <Button onClick={() => said("チケットを作る面が開きます")}>チケットを作る</Button>;
  return <TicketsFrame>{setup ? <TodaySetup /> : <TodayEmpty create={create} />}</TicketsFrame>;
}
