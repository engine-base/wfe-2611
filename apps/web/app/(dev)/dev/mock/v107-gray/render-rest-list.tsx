"use client";
// まだ押せない所の下見（K-2040）：チケットの一覧の「行を選んでまとめて変える」と、条件を組む箱の「まとまり」。
//   本番の部品（ListTable・ListTools・ListSearch・ConditionBuilder・外枠）に見本の値を渡すだけ（口は呼ばない）。押した変化はこの頁の中だけ
import { useState, type ReactNode } from "react";
import { ListSearch, ListTools } from "@/features/F4/ticket-list/list-filter";
import { ListPickBar } from "@/features/F4/ticket-list/list-pick-bar";
import { ListTable, type ListPick } from "@/features/F4/ticket-list/list-table";
import { SAMPLE_STAGES } from "@/features/F4/ticket-list/sample-masters";
import "@/features/F4/ticket-list/ticket-list.css";
import { COND_ITEMS, GROUP_ROWS } from "@/features/F7/saved/sample";
import {
  ConditionBuilder,
  GROUP_JOINS,
  type ConditionGroupActs,
  type ConditionItem,
  type ConditionRow,
} from "@/features/F7/saved/views";
import type { Theme } from "@/lib/theme";
import { COLUMNS, Frame, GroupHead, groupCrumbs } from "../f7/states/overview";

const NOOP = () => undefined;
const AI_SAMPLE = "鈴木さん担当で今週期限の提案、終わってないもの";

function ListScreen({
  theme,
  middle,
  pick,
  bar,
}: {
  theme: Theme;
  middle?: ReactNode;
  pick?: ListPick;
  bar?: ReactNode;
}) {
  return (
    <Frame theme={theme} crumbs={groupCrumbs("一覧")}>
      <div className="k-root k-list-page">
        <GroupHead view="list" />
        <div className="k-list-body">
          <section className="k-list-main" aria-labelledby="tickets-title">
            <ListSearch onQuery={NOOP} sampleStages={SAMPLE_STAGES} />
            {middle}
            <div className="k-list-panel">
              <ListTools columns={COLUMNS} />
              <ListTable
                rows={GROUP_ROWS}
                columns={["number", "title", "stage", "assignee", "due"]}
                sections={false}
                selectable
                hasMore={false}
                loadingMore={false}
                moreError={null}
                onMore={NOOP}
                {...(pick ? { pick } : {})}
              />
              {bar}
            </div>
          </section>
        </div>
      </div>
    </Frame>
  );
}

const PICKED: readonly string[] = ["eg-124", "eg-126"];

function Picking({ theme }: { theme: Theme }) {
  const [ids, setIds] = useState<ReadonlySet<string>>(() => new Set(PICKED));
  const pick: ListPick = {
    ids,
    onPick: (id, on) => setIds((cur) => new Set(on ? [...cur, id] : [...cur].filter((x) => x !== id))),
    onAll: (on) => setIds(new Set(on ? GROUP_ROWS.map((r) => r.id) : [])),
  };
  return (
    <ListScreen
      theme={theme}
      pick={pick}
      bar={<ListPickBar count={ids.size} onAct={NOOP} onClear={() => setIds(new Set())} />}
    />
  );
}

const OWNER: ConditionItem = { kind: "row", row: { field: "担当者", op: "が", values: ["鈴木"] } };
const BLANK: ConditionRow = { field: "", op: "が" };
const GROUPED: readonly ConditionItem[] = [
  OWNER,
  {
    kind: "group",
    join: GROUP_JOINS[0],
    rows: [
      { field: "状態", op: "が", values: ["作業中"] },
      { field: "期限", op: "が", text: "今週（11/02〜11/08）" },
    ],
  },
];

type Group = Extract<ConditionItem, { kind: "group" }>;

function Grouping({ theme }: { theme: Theme }) {
  const [items, setItems] = useState<readonly ConditionItem[]>(GROUPED);
  const edit = (at: number, next: (g: Group) => Group) =>
    setItems((cur) => cur.map((it, i) => (i === at && it.kind === "group" ? next(it) : it)));
  const acts: ConditionGroupActs = {
    onAdd: () => setItems((cur) => [...cur, { kind: "group", join: GROUP_JOINS[0], rows: [BLANK] }]),
    onJoin: (at, join) => edit(at, (g) => ({ ...g, join })),
    onAddRow: (at) => edit(at, (g) => ({ ...g, rows: [...g.rows, BLANK] })),
    onRemoveRow: (at, row) => edit(at, (g) => ({ ...g, rows: g.rows.filter((_, j) => j !== row) })),
    onRemove: (at) => setItems((cur) => cur.filter((_, i) => i !== at)),
  };
  return <ListScreen theme={theme} middle={<ConditionBuilder aiSample={AI_SAMPLE} items={items} groupActs={acts} />} />;
}

export const REST_LIST_VIEWS = {
  "v107-rest-list-now": ListScreen,
  "v107-rest-pick": Picking,
  "v107-rest-cond-now": ({ theme }: { theme: Theme }) => (
    <ListScreen theme={theme} middle={<ConditionBuilder aiSample={AI_SAMPLE} items={COND_ITEMS} />} />
  ),
  "v107-rest-cond": Grouping,
};
