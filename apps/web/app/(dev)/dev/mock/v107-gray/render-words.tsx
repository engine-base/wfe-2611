"use client";
// 下絵（K-2070・M-10）：ことばで探す。ことばを入れて「条件にする」→ 条件の行に案が入る → 直す → 「この条件で見る」で一覧に当てる。
//   本番の一覧の部品（ListSearch・ListTable・ConditionBuilder）に見本の値を渡すだけ。案を作るのは見本の簡単な読み取りで、AI も口も呼ばない
import { useState, type ReactNode } from "react";
import { Button, Callout, Empty } from "@/components/k";
import { parseGroups, type GroupTerm } from "@/features/F4/ticket-list/cond-groups";
import { ListSearch, ListTools } from "@/features/F4/ticket-list/list-filter";
import { ListTable } from "@/features/F4/ticket-list/list-table";
import { SAMPLE_KINDS, SAMPLE_STAGES } from "@/features/F4/ticket-list/sample-masters";
import "@/features/F4/ticket-list/ticket-list.css";
import type { ListItem } from "@/features/F4/ticket-list/use-ticket-list";
import { AiConditionBox, type AiConditionState } from "@/features/F7/saved/ai-condition";
import { NOT_DONE } from "@/features/F7/saved/filter-params";
import { GROUP_ROWS, TODAY } from "@/features/F7/saved/sample";
import type { CondRowSeed } from "@/features/F7/saved/use-cond-rows";
import { ConditionBuilder } from "@/features/F7/saved/views";
import type { Theme } from "@/lib/theme";
import { COLUMNS, Frame, GroupHead, groupCrumbs } from "../f7/states/overview";
import { useAfter } from "./render-decide-frame";

const NOOP = () => undefined;
const SAMPLE_TEXT = "鈴木さん担当で今週期限の提案、終わってないもの";

// 選び肢の id は本番と同じ形（uuid）。まとまりの条件は uuid でないと読めない（cond-groups.ts）
const uuid = (group: number, n: number) => `00000000-0000-4000-8000-${String(group * 1000 + n).padStart(12, "0")}`;
const named = (group: number, names: readonly string[]) => names.map((name, i) => ({ id: uuid(group, i + 1), name }));
const PEOPLE = named(1, ["高本", "鈴木", "佐藤"]);
const KINDS = named(
  2,
  SAMPLE_KINDS.map((k) => k.name),
);
const STAGES = named(
  3,
  SAMPLE_STAGES.map((s) => s.name),
);
const CHOICES = { people: PEOPLE, kinds: KINDS, stages: STAGES };
const DONE = "完了";
/** 条件にできる項目がまだ無いことば */
const UNKNOWN = ["提案", "見積", "急ぎ", "大事"] as const;

const seed = (field: CondRowSeed["field"], op: string, value: string): CondRowSeed => ({
  field,
  op,
  value,
  from: "",
  to: "",
});
/** 見本の読み取り：入っていることばを条件の行に直す */
function proposeOf(text: string): { rows: CondRowSeed[]; skipped: string[] } {
  const person = PEOPLE.find((p) => text.includes(p.name));
  const kind = KINDS.find((k) => text.includes(k.name));
  const stage = STAGES.find((s) => s.name !== DONE && text.includes(s.name));
  const due = [
    { word: "今日", value: "today" },
    { word: "今週", value: "week" },
    { word: "来週", value: "next" },
  ].find((d) => text.includes(d.word));
  const open = /終わって(い)?ない|未完了|完了していない/.test(text);
  return {
    rows: [
      ...(person ? [seed("assignee", "が", person.id)] : []),
      ...(kind ? [seed("kind", "が", kind.id)] : []),
      ...(due ? [seed("due", "は", due.value)] : []),
      ...(stage ? [seed("stage", "が", stage.id)] : open ? [seed("stage", "でない", NOT_DONE)] : []),
    ],
    skipped: UNKNOWN.filter((w) => text.includes(w)),
  };
}

const nameIn = (xs: readonly { id: string; name: string }[], id: string) => xs.find((x) => x.id === id)?.name;
function hit(row: ListItem, t: GroupTerm): boolean {
  switch (t.name) {
    case "assignee_id":
      return row.assignee?.display_name === nameIn(PEOPLE, t.id);
    case "kind_id":
      return row.kind?.name === nameIn(KINDS, t.id);
    case "stage_id":
      return row.stage?.name === nameIn(STAGES, t.id);
    case "done":
      return (row.stage?.name === DONE) === t.done;
    case "due_on":
      return row.due_on !== null && row.due_on >= t.from && row.due_on <= t.to;
    case "cf":
      return true;
  }
}
/** 条件の欄（一覧の口に送る物と同じ形）を見本の行に当てる */
function filterRows(p: Readonly<Record<string, string>>): ListItem[] {
  const terms: GroupTerm[] = [
    ...(["assignee_id", "kind_id", "stage_id"] as const).flatMap((name) => (p[name] ? [{ name, id: p[name] }] : [])),
    ...(p["done"] ? [{ name: "done" as const, done: p["done"] === "true" }] : []),
    ...(p["due_from"] && p["due_to"] ? [{ name: "due_on" as const, from: p["due_from"], to: p["due_to"] }] : []),
  ];
  const groups = parseGroups(p["groups"]);
  return GROUP_ROWS.filter(
    (r) =>
      terms.every((t) => hit(r, t)) &&
      groups.every((g) => (g.join === "any" ? g.terms.some((t) => hit(r, t)) : g.terms.every((t) => hit(r, t)))),
  );
}

interface SceneProps {
  theme: Theme;
  text?: string;
  first?: AiConditionState;
  /** AI に頼める人か（頼めない人には、ことばの箱を出さない） */
  canAsk?: boolean;
}
function WordsScene({ theme, text: start = SAMPLE_TEXT, first = { kind: "idle" }, canAsk = true }: SceneProps) {
  const [text, setText] = useState(start);
  const [state, setState] = useState<AiConditionState>(first);
  const [proposal, setProposal] = useState<readonly CondRowSeed[] | null>(null);
  const [building, setBuilding] = useState(true);
  const [applied, setApplied] = useState<Readonly<Record<string, string>> | null>(null);
  const { after, stop } = useAfter();
  const ask = () => {
    setState({ kind: "thinking" });
    after(() => {
      const p = proposeOf(text);
      if (p.rows.length === 0) return setState({ kind: "none" });
      setProposal(p.rows);
      setState({ kind: "filled", skipped: p.skipped });
    });
  };
  const rows = applied ? filterRows(applied) : GROUP_ROWS;
  const box = canAsk ? (
    <AiConditionBox
      text={text}
      onText={setText}
      state={state}
      onAsk={ask}
      onStop={() => {
        stop();
        setState({ kind: "idle" });
      }}
    />
  ) : null;
  return (
    <Frame theme={theme} crumbs={groupCrumbs("一覧")}>
      <div className="k-root k-list-page">
        <GroupHead view="list" />
        <div className="k-list-body">
          <section className="k-list-main" aria-labelledby="tickets-title">
            <ListSearch onQuery={NOOP} sampleStages={SAMPLE_STAGES} />
            {building ? (
              <ConditionBuilder
                aiSample={SAMPLE_TEXT}
                ai={box}
                {...(proposal ? { proposal } : {})}
                today={TODAY}
                choices={CHOICES}
                onApply={setApplied}
                onBack={() => {
                  setBuilding(false);
                  setApplied(null);
                }}
              />
            ) : (
              <div>
                <Button size="sm" variant="outlined" onClick={() => setBuilding(true)}>
                  条件を組む
                </Button>
              </div>
            )}
            {applied ? <Callout>この条件に当たるチケットは {rows.length} 件です</Callout> : null}
            <div className="k-list-panel">
              <ListTools columns={COLUMNS} />
              {rows.length === 0 ? (
                <Empty title="この条件に当たるチケットはありません">上の条件を直して、もう一度見てください</Empty>
              ) : (
                <ListTable
                  rows={rows}
                  columns={["number", "title", "stage", "assignee", "due"]}
                  sections={false}
                  hasMore={false}
                  loadingMore={false}
                  moreError={null}
                  onMore={NOOP}
                />
              )}
            </div>
          </section>
        </div>
      </div>
    </Frame>
  );
}

type View = (p: { theme: Theme }) => ReactNode;
export const WORDS_VIEWS: Readonly<Record<string, View>> = {
  "v107-words": ({ theme }) => <WordsScene theme={theme} />,
  "v107-words-empty": ({ theme }) => <WordsScene theme={theme} text="いい感じのもの" first={{ kind: "none" }} />,
  "v107-words-failed": ({ theme }) => <WordsScene theme={theme} first={{ kind: "failed" }} />,
  "v107-words-wait": ({ theme }) => <WordsScene theme={theme} first={{ kind: "thinking" }} />,
  "v107-words-denied": ({ theme }) => <WordsScene theme={theme} canAsk={false} />,
};
