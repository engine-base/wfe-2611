"use client";
// 「今日やること」の表（K-2037）：チケットの一覧と同じ見た目の共通の表（features/V2/list-table.tsx）に、今日の分の列と押す物を渡す。
//   行の頭の印：朝は「今日やる」を選ぶ・日中は終わりの印・AI に任せた物は顔。題名を押すと、いつものチケットの窓が開く。
//   詰まっている・引き継げる仕事・目標が決まっていないチケットも同じ表（列と押す物だけが違う）
import type { Route } from "next";
import { Bot, Flame } from "lucide-react";
import Link from "next/link";
import type { MouseEvent } from "react";
import { Avatar, Badge, Button, Checkbox, ColorTag } from "@/components/k";
import { ListTable, type ListColumn } from "@/features/V2/list-table";
import "@/features/F4/ticket-list/list-tree.css";
import type { TodayRow, TodaySection } from "./today-data";
import type { QueueData, QueueLine } from "./today-queue";
import type { Move } from "./today-types";
import "./today.css";

/** 題名を押して窓に開く的 */
export type OpenTicket = (row: { id: string; number: string; title: string }) => void;

function openClick(r: TodayRow, onOpen: OpenTicket) {
  return (e: MouseEvent<HTMLAnchorElement>): void => {
    if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    e.preventDefault();
    onOpen({ id: r.id, number: r.number, title: r.title });
  };
}
/** 題名の升：題名のリンク。下に 子の進み・札・次の一手 */
function TitleCell({ r, onOpen }: { r: TodayRow; onOpen: OpenTicket }) {
  const sub = r.progress !== undefined || r.tags.length > 0 || r.note !== undefined;
  return (
    <span className="k-list-tree-line k-today-line">
      <span className="k-list-tree-indent" aria-hidden="true" />
      <span className="k-today-title">
        <Link
          className="k-list-link"
          href={`/tickets/${encodeURIComponent(r.id)}` as Route}
          prefetch={false}
          onClick={openClick(r, onOpen)}
        >
          <span className="k-list-tree-title">{r.title}</span>
        </Link>
        {sub ? (
          <span className="k-today-sub">
            {r.progress ? (
              <span className="k-list-tree-kids">
                子 {r.progress}
                <span className="sr-only"> 件が終わり</span>
              </span>
            ) : null}
            {r.tags.map((t) => (
              <Badge key={t.label} tone={t.tone}>
                {t.label}
              </Badge>
            ))}
            {r.note ? <span className="k-today-meta">{r.note}</span> : null}
          </span>
        ) : null}
      </span>
    </span>
  );
}

function columnsOf<R extends TodayRow>(onOpen: OpenTicket) {
  const number: ListColumn<R> = { key: "number", header: "番号", dim: true, cell: (r) => r.number };
  const title: ListColumn<R> = {
    key: "title",
    header: "題名",
    title: true,
    cell: (r) => <TitleCell r={r} onOpen={onOpen} />,
  };
  const stage: ListColumn<R> = {
    key: "stage",
    header: "状態",
    cell: (r) => <ColorTag color={r.stage.color}>{r.stage.name}</ColorTag>,
  };
  const due: ListColumn<R> = {
    key: "due",
    header: "期限",
    cellAttrs: (r) => ({ "data-late": r.late ? "" : undefined }),
    cell: (r) => (
      <span>
        {r.due}
        {r.late ? (
          <span className="k-list-late" role="img" aria-label="期限切れ">
            <Flame aria-hidden="true" />
          </span>
        ) : null}
      </span>
    ),
  };
  const time = (header: string): ListColumn<R> => ({ key: "time", header, dim: true, cell: (r) => r.time });
  return { number, title, stage, due, time };
}
const rowAttrs = (r: TodayRow) => ({
  "data-depth": r.level === "child" ? 1 : 0,
  "data-done": r.done ? "" : undefined,
});

export interface TodayTableProps {
  section: TodaySection;
  /** 今日やると選んだチケット（朝だけ使う） */
  picked: readonly string[];
  busy: boolean;
  /** 窓に開いている番号 */
  openNumber: string | null;
  onOpen: OpenTicket;
  onPick: (id: string, on: boolean) => void;
  /** 終わりの印を付けた・外した */
  onDone: (id: string, on: boolean) => void;
  onTomorrow: (id: string) => void;
  /** 引き継いでもらう（小窓を開く） */
  onHandover: (id: string) => void;
  onMove: (id: string, to: Move) => void;
}

function Lead({ r, p }: { r: TodayRow; p: TodayTableProps }) {
  const { lead } = p.section;
  if (lead === "pick")
    return r.level === "child" ? null : (
      <Checkbox
        aria-label={`${r.title} を今日やる`}
        checked={p.picked.includes(r.id)}
        onChange={(e) => p.onPick(r.id, e.target.checked)}
      />
    );
  if (r.ai && !r.done) return <Bot aria-hidden="true" size={16} />;
  if (lead === "none") return null;
  return (
    <Checkbox
      aria-label={`${r.title} を終わりにする`}
      checked={r.done}
      onChange={(e) => p.onDone(r.id, e.target.checked)}
    />
  );
}
const MOVES: readonly { to: Move; label: string }[] = [
  { to: "tomorrow", label: "明日へ" },
  { to: "drop", label: "今日から外す" },
];
/** 行の右の押す物：日中は［明日へ］・整理の間は行き先の 2 択。どちらにも［引き継いでもらう］ */
function RowAct({ r, p }: { r: TodayRow; p: TodayTableProps }) {
  if (r.level === "child") return null;
  const handover = (
    <Button variant="ghost" size="sm" disabled={p.busy} onClick={() => p.onHandover(r.id)}>
      引き継いでもらう
    </Button>
  );
  if (p.section.act === "tomorrow")
    return (
      <span className="k-today-moves">
        <Button variant="ghost" size="sm" disabled={p.busy} onClick={() => p.onTomorrow(r.id)}>
          明日へ
        </Button>
        {handover}
      </span>
    );
  return (
    <span className="k-today-moves" role="group" aria-label={`${r.title} の行き先`}>
      {MOVES.map((m) => (
        <Button
          key={m.to}
          variant={r.move === m.to ? "outlined" : "ghost"}
          size="sm"
          aria-pressed={r.move === m.to}
          onClick={() => p.onMove(r.id, m.to)}
        >
          {m.label}
        </Button>
      ))}
      {handover}
    </span>
  );
}

/** 今日の分の区画 1 つの表 */
export function TodayTable(p: TodayTableProps) {
  const { section: s } = p;
  const c = columnsOf<TodayRow>(p.onOpen);
  const columns: ListColumn<TodayRow>[] = [
    c.number,
    c.title,
    c.stage,
    ...(s.key === "ai" || s.key === "done" ? [] : [c.due]),
    c.time(s.key === "done" ? "実績" : "見込み"),
    ...(s.act ? [{ key: "act", header: "操作", cell: (r: TodayRow) => <RowAct r={r} p={p} /> }] : []),
  ];
  const lead = s.lead !== "none" || s.rows.some((r) => r.ai && !r.done);
  return (
    <ListTable
      className="k-today-table"
      label={s.title}
      columns={columns}
      rows={s.rows}
      rowKey={(r) => r.id}
      openKey={s.rows.find((r) => r.number === p.openNumber)?.id}
      none={s.empty}
      tree
      rowAttrs={rowAttrs}
      {...(lead ? { lead: (r: TodayRow) => <Lead r={r} p={p} /> } : {})}
    />
  );
}

export interface QueueTableProps {
  data: QueueData;
  busy: boolean;
  openNumber: string | null;
  onOpen: OpenTicket;
  onTake: (id: string) => void;
  onGoal: (id: string) => void;
}
function QueueRowAct({ r, p }: { r: QueueLine; p: QueueTableProps }) {
  if (r.act === "approvals")
    return (
      <Link className="k-link" href="/approvals">
        承認待ちを開く
      </Link>
    );
  if (!r.act) return null;
  const go = r.act === "take" ? p.onTake : p.onGoal;
  return (
    <Button variant="outlined" size="sm" disabled={p.busy} onClick={() => go(r.id)}>
      {r.act === "take" ? "引き継ぐ" : "目標を選ぶ"}
    </Button>
  );
}
/** 例外の見え方の表（詰まっている・引き継げる仕事・目標が決まっていないチケット） */
export function QueueTable(p: QueueTableProps) {
  const c = columnsOf<QueueLine>(p.onOpen);
  const owner: ListColumn<QueueLine> = {
    key: "owner",
    header: "担当",
    cell: (r) => (
      <span className="k-list-who">
        <Avatar id={r.owner} name={r.owner} />
        {r.owner}
      </span>
    ),
  };
  const why: ListColumn<QueueLine> = {
    key: "why",
    header: "理由",
    wrap: true,
    cell: (r) =>
      r.why ? (
        <span className="k-today-sub">
          <Badge tone={r.why.tag.tone}>{r.why.tag.label}</Badge>
          {r.why.text ? <span className="k-today-meta">{r.why.text}</span> : null}
        </span>
      ) : null,
  };
  const since: ListColumn<QueueLine> = { key: "since", header: "いつから", dim: true, cell: (r) => r.since };
  const act: ListColumn<QueueLine> = { key: "act", header: "操作", cell: (r) => <QueueRowAct r={r} p={p} /> };
  const middle = p.data.key === "blocked" ? [why, since] : [c.due, c.time("見込み")];
  return (
    <ListTable
      className="k-today-table"
      label={p.data.title}
      columns={[c.number, c.title, owner, ...middle, act]}
      rows={p.data.rows}
      rowKey={(r) => r.id}
      openKey={p.data.rows.find((r) => r.number === p.openNumber)?.id}
      none="いまは 0 件です。"
      tree
      rowAttrs={rowAttrs}
    />
  );
}
