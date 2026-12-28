"use client";
// 「今日やること」の本文（K-2037）：チケットの画面（/tickets?view=today）の見出しとタブの下に入る入れ物。口の値と押した時の動きを部品に渡す。
//   道：?date=（日・形が違えば無い物）・?part=（blocked・pool・orphan・digest）。窓（?open=<番号>）はチケットの画面が持つ。
//   日を替える・例外を開くは道を書き換えるだけ（見出し・タブ・左のメニューは描き直さない）。選び・行き先は日ごとに作り直す（key＝日）。
//   読む口は use-today.ts・書く口は use-today-acts.ts・見た目は views.tsx・today-more.tsx
import type { Route } from "next";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { Button, ErrorState, Loading, NoAccess } from "@/components/k";
import { PAGE_ERROR } from "@/components/k/error-of";
import {
  CapacityDialog,
  GoalDialog,
  HandoverDialog,
  LearnedDialog,
  RaiseDialog,
  type GoalChoice,
} from "@/features/V2/today/dialogs";
import { aiNameOf, modeOf, findItem, partsOf, screenOf, sectionsOf } from "@/features/V2/today/today-data";
import { DigestView, QueueView, TodayEmpty, TodaySetup } from "@/features/V2/today/today-more";
import { digestOf, isQueueKey, queueLinks, queueOf } from "@/features/V2/today/today-queue";
import type { OpenTicket } from "@/features/V2/today/today-table";
import { isYmd } from "@/features/V2/today/today-text";
import type { QueueKey, TodayDay } from "@/features/V2/today/today-types";
import { TodayView } from "@/features/V2/today/views";
import { useHandoverPeople, useToday, type TodayApi } from "./use-today";
import { GOAL_OWN, GOAL_PREFIX, useDayActs, useDigestActs, useHandoverActs, useQueueActs } from "./use-today-acts";

const DIGEST_EMPTY = {
  none: "まだまとめていません。「今日やること」の［まとめる］から頼めます。",
  pending: "まとめています。あなたの PC で読んでいるので、少し待つと出ます。",
  failed: "まとめられませんでした。「今日やること」の［まとめる］から、もう一度頼めます。",
  unread: "まとめを読み込めませんでした。開き直してください。",
} as const;

/** 「今日やること」の道（今日の分は date を付けない） */
export function todayHref(p: { date?: string | null; part?: string | null } = {}): string {
  const q = new URLSearchParams({ view: "today" });
  if (p.date) q.set("date", p.date);
  if (p.part) q.set("part", p.part);
  return `/tickets?${q.toString()}`;
}

export interface TodayBodyProps {
  /** 窓に開く（チケットの画面の窓） */
  onOpen: OpenTicket;
  /** 窓に開いている番号（閉じていれば null） */
  openNumber: string | null;
  /** チケットを作る面を開く */
  onCreate: () => void;
}
interface PartProps extends TodayBodyProps {
  api: TodayApi;
  d: TodayDay;
  /** 道の ?date=（今日なら null） */
  date: string | null;
}

/** 本文の行（見出しとタブの下）。チケットの一覧と同じ箱 */
function Pane({ children }: { children: ReactNode }) {
  return (
    <div className="k-list-body k-fixed-scroll">
      <section className="k-list-main" aria-label="今日やること">
        {children}
      </section>
    </div>
  );
}
/** 読めない時：正本の文と［もう一度］。読み直している間は押せない */
function Failed({ code, onReload }: { code: string; onReload: () => Promise<unknown> }) {
  const [busy, setBusy] = useState(false);
  const again = (): void => {
    setBusy(true);
    void onReload().finally(() => setBusy(false));
  };
  return <ErrorState code={code} acts={[again]} busy={busy} />;
}

/** 「引き継いでもらう」の小窓。相手は自分のほかのメンバー（開いた時に読む） */
function Handover({ api, d, acts }: { api: TodayApi; d: TodayDay; acts: ReturnType<typeof useHandoverActs> }) {
  const people = useHandoverPeople(true);
  const t = acts.id ? findItem(d, acts.id) : undefined;
  const me = api.shell?.member.id;
  return (
    <HandoverDialog
      target={t ? `${t.number} ${t.title}` : ""}
      people={people ? people.filter((p) => p.id !== me).map((p) => ({ value: p.id, label: p.display_name })) : people}
      busy={acts.busy}
      onGo={acts.onGo}
      onClose={acts.close}
      {...(acts.error ? { error: acts.error } : {})}
    />
  );
}

/** いつもの形（朝・日中・夕方・別の日）。日ごとに作り直す */
function DayPart({ api, d, date, onOpen, openNumber, onCreate }: PartProps) {
  const router = useRouter();
  const go = (href: string): void => router.replace(href as Route, { scroll: false });
  const s = useDayActs({
    api,
    d,
    onDigest: () => router.push(todayHref({ date, part: "digest" }) as Route, { scroll: false }),
  });
  const pass = useHandoverActs(api);
  const screen = screenOf({ setupLeft: api.shell?.setup_left ?? 0, any: api.any ?? true });
  if (screen === "setup") return <TodaySetup />;
  if (screen === "empty")
    return (api.shell?.writable.length ?? 0) > 0 ? (
      <TodayEmpty create={<Button onClick={onCreate}>チケットを作る</Button>} />
    ) : (
      <TodayEmpty />
    );

  const mode = modeOf(d, s.edit);
  const ui = { picked: s.picked, moves: s.moves };
  const planned: TodayDay = s.capacity === undefined ? d : { ...d, plan: { ...d.plan, capacity_minutes: s.capacity } };
  const aiName = aiNameOf(api.aiName);
  const links = d.view === "member" ? [] : queueLinks(api.queue?.q.counts ?? null);
  const room = planned.plan.capacity_minutes;
  return (
    <>
      <TodayView
        aiName={aiName}
        day={{ value: d.date, today: d.today }}
        mode={mode}
        editing={s.edit !== null}
        parts={partsOf(planned, api.notes, mode, ui)}
        sections={sectionsOf(d, mode, ui, aiName)}
        picked={s.picked}
        links={links.map((l) => ({ ...l, href: todayHref({ date, part: l.key }) }))}
        openNumber={openNumber}
        busy={s.busy}
        acts={{
          ...s.acts,
          onOpen,
          onHandover: pass.open,
          onDay: (ymd) => go(todayHref({ date: ymd === d.today ? null : ymd })),
        }}
      />
      {s.room.asking ? (
        <CapacityDialog
          value={room === null ? "" : String(room)}
          busy={s.busy}
          onGo={s.room.onGo}
          onClose={s.room.onClose}
          {...(s.room.asking.error ? { error: s.room.asking.error } : {})}
        />
      ) : null}
      {pass.id ? <Handover api={api} d={d} acts={pass} /> : null}
    </>
  );
}

const OWN: GoalChoice = { value: GOAL_OWN, label: "自主目標にする", hint: "上と関係なく自分で決める" };
/** 選べる目標：道しるべの行に在る目標と、自主目標 */
function goalsOf(api: TodayApi): GoalChoice[] {
  const found = new Map((api.queue?.q.rows ?? []).flatMap((r) => (r.goal ? [[r.goal.id, r.goal.title] as const] : [])));
  return [...[...found].map(([id, label]) => ({ value: `${GOAL_PREFIX}${id}`, label })), OWN];
}

/** 詰まっている・引き継げる仕事・目標が決まっていないチケット */
function QueuePart({ api, d, date, part, onOpen, openNumber }: PartProps & { part: QueueKey }) {
  const acts = useQueueActs(api);
  if (api.queue === undefined) return <Loading shape="table" />;
  if (api.queue === null) return <Failed code={PAGE_ERROR.loadFailed} onReload={api.reloadQueue} />;
  const { q, at } = api.queue;
  const target = q.rows.find((r) => r.id === acts.goalOf);
  return (
    <>
      <QueueView
        backHref={todayHref({ date })}
        data={queueOf(part, q, { today: d.today, now: at, aside: api.notes?.letter.body?.asides?.[part] ?? null })}
        busy={acts.busy}
        openNumber={openNumber}
        onOpen={onOpen}
        onTake={acts.onTake}
        onGoal={acts.openGoal}
      />
      {target ? (
        <GoalDialog
          target={`${target.number} ${target.title}`}
          choices={goalsOf(api)}
          busy={acts.busy}
          onGo={acts.onGoal}
          onClose={acts.closeGoal}
          {...(acts.error ? { error: acts.error } : {})}
        />
      ) : null}
    </>
  );
}

/** 昨日の会話から覚えたこと */
function DigestPart({ api, date }: { api: TodayApi; date: string | null }) {
  const acts = useDigestActs(api);
  if (!api.notesRead) return <Loading shape="table" />;
  const note = api.notes?.digest;
  const body = note?.state === "ready" ? note.body : null;
  const empty = !note ? DIGEST_EMPTY.unread : note.state === "ready" ? DIGEST_EMPTY.failed : DIGEST_EMPTY[note.state];
  const { dialog } = acts;
  const base = { busy: acts.busy, onClose: acts.close, ...(acts.error ? { error: acts.error } : {}) };
  return (
    <>
      <DigestView
        backHref={todayHref({ date })}
        data={body ? digestOf(body, note?.done_at ?? null) : null}
        empty={empty}
        busy={acts.busy}
        onItem={acts.onItem}
      />
      {dialog?.kind === "fix" ? (
        <LearnedDialog {...base} title={dialog.item.title} note={dialog.item.note} onGo={acts.onFix} />
      ) : null}
      {dialog?.kind === "raise" ? (
        <RaiseDialog
          {...base}
          target={dialog.item.title}
          choices={(api.shell?.groups ?? []).map((g) => ({ value: g.id, label: g.name }))}
          value={dialog.item.raise_group_id ?? ""}
          onGo={acts.onRaise}
        />
      ) : null}
    </>
  );
}

function Inner(p: TodayBodyProps) {
  const params = useSearchParams();
  const asked = params.get("date");
  const date = isYmd(asked) ? asked : null;
  const part = params.get("part");
  const api = useToday({ date, part });
  // 窓で直した物（状態・期限・担当）を、窓を閉じた時に合わせる
  const { reloadAll } = api;
  const was = useRef(p.openNumber);
  useEffect(() => {
    const closed = was.current !== null && p.openNumber === null;
    was.current = p.openNumber;
    if (closed) void reloadAll();
  }, [p.openNumber, reloadAll]);

  const read = api.day;
  if (!read || read.kind === "wait") return <Loading shape="table" />;
  if (read.kind === "forbidden") return <NoAccess />;
  if (read.kind === "failed") return <Failed code={read.code} onReload={api.reloadDay} />;
  const d = read.data;
  if (part === "digest") return <DigestPart api={api} date={date} />;
  if (d.view !== "member" && isQueueKey(part)) return <QueuePart {...p} api={api} d={d} date={date} part={part} />;
  if (api.any === undefined) return <Loading shape="table" />;
  return <DayPart key={d.date} {...p} api={api} d={d} date={date} />;
}

export function TodayBody(p: TodayBodyProps) {
  return (
    <Pane>
      <Inner {...p} />
    </Pane>
  );
}
