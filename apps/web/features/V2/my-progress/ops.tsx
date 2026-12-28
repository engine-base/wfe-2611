"use client";
// 自分の目標（K-2054）：右の面の頭に出す選んだ目標の操作と、その小窓。見た目だけ（送るのは呼ぶ側）。
//   いつ出すか：自分か自分の配下の目標を選んだ時。直せない目標には出さない（右の面の訳が出る）。
//   どの形で出すか：合意待ちなら 受ける（濃い）・断る／人が実績を入れる目標なら 実績を入れる／目標の形は 目標を直す（目標の改訂の画面へ）。
//   押した後：受ける はその場で変わる。断る・実績を入れる・自主目標を足す は小窓を開く
import { Button, Radio, RadioGroup, Row } from "@/components/k";
import type { GoalRow } from "@/features/V2/goals/goal-shape";
import type { TreeNode } from "@/features/V2/goals/tree";
import type { Body, FormBase } from "@/features/V2/hypotheses/form-kit";
import { Day, FormDialog, Line, Lines, Note, numIn, textIn, useFields } from "@/features/V2/hypotheses/form-kit";

export type ProgressForm = { kind: "goal" } | { kind: "entry"; goal: GoalRow } | { kind: "decline"; goal: GoalRow };

export function GoalOps(p: {
  node: TreeNode;
  goals: readonly GoalRow[];
  busy: boolean;
  /** 目標の改訂の画面が在るか */
  canRevise: boolean;
  onOpen: (f: ProgressForm) => void;
  onAgree: (g: GoalRow) => void;
}) {
  const g = p.goals.find((x) => x.id === p.node.id);
  if (!g || g.ended_at !== null) return null;
  const waiting = g.mine && g.owner_kind === "member" && g.agreement === "waiting";
  const enters = g.can_edit && g.actual_from === "manual" && !waiting;
  const revise = g.can_edit && p.canRevise;
  if (!waiting && !enters && !revise) return null;
  return (
    <Row>
      {waiting ? (
        <>
          <Button size="sm" disabled={p.busy} onClick={() => p.onAgree(g)}>
            この目標を受ける
          </Button>
          <Button variant="ghost" size="sm" disabled={p.busy} onClick={() => p.onOpen({ kind: "decline", goal: g })}>
            断る
          </Button>
        </>
      ) : null}
      {enters ? (
        <Button size="sm" disabled={p.busy} onClick={() => p.onOpen({ kind: "entry", goal: g })}>
          実績を入れる
        </Button>
      ) : null}
      {revise ? (
        <a className="k-btn" data-variant="outlined" data-size="sm" href={`/goals/${g.id}/edit`}>
          目標を直す
        </a>
      ) : null}
    </Row>
  );
}

type Send = FormBase & { today: string; onGo: (body: Body) => void };

/** 自主目標：上の目標につながらない、自分だけの目標 */
function GoalForm(p: Send) {
  const f = useFields(
    {
      title: "",
      why: "",
      target_value: "",
      unit: "",
      period_start: p.today,
      period_end: "",
      actual_from: "manual",
      entry_mode: "add",
    },
    p.error,
  );
  const v = f.values;
  const go = () => {
    if (!f.check(["title", "target_value", "unit", "period_start", "period_end"], ["target_value"])) return;
    const manual = v["actual_from"] === "manual";
    const why = textIn(v["why"]);
    p.onGo({
      owner_kind: "member",
      title: textIn(v["title"]),
      target_value: numIn(v["target_value"]),
      unit: textIn(v["unit"]),
      period_start: textIn(v["period_start"]),
      period_end: textIn(v["period_end"]),
      ...(why ? { why } : {}),
      actual_from: v["actual_from"],
      ...(manual ? { entry_mode: v["entry_mode"] } : {}),
    });
  };
  return (
    <FormDialog {...p} title="自主目標を足す" go="足す" rest={f.rest} onGo={go}>
      <Line f={f} name="title" label="目標" required max={80} />
      <Lines f={f} name="why" label="なぜこの目標か" max={400} />
      <Line f={f} name="target_value" label="目標値" required numeric />
      <Line f={f} name="unit" label="単位" required max={20} hint="件・万円・% など" />
      <Day f={f} name="period_start" label="始める日" required today={p.today} />
      <Day f={f} name="period_end" label="終わる日" required today={p.today} />
      <RadioGroup
        legend="実績の入れ方"
        name="actual_from"
        value={v["actual_from"] ?? ""}
        onValueChange={(x) => f.set("actual_from", x)}
      >
        <Radio value="manual">自分で入れる</Radio>
        <Radio value="tickets">結んだチケットの完了を数える</Radio>
      </RadioGroup>
      {v["actual_from"] === "manual" ? (
        <RadioGroup
          legend="入れた数の数え方"
          name="entry_mode"
          value={v["entry_mode"] ?? ""}
          onValueChange={(x) => f.set("entry_mode", x)}
        >
          <Radio value="add">足していく</Radio>
          <Radio value="latest">いまの値を入れ直す</Radio>
        </RadioGroup>
      ) : null}
    </FormDialog>
  );
}

function EntryForm(p: Send & { goal: GoalRow }) {
  const latest = p.goal.entry_mode === "latest";
  const f = useFields({ occurred_on: p.today, value: "", note: "" }, p.error);
  const v = f.values;
  const go = () => {
    if (!f.check(["occurred_on", "value"], ["value"])) return;
    const note = textIn(v["note"]);
    p.onGo({ occurred_on: textIn(v["occurred_on"]), value: numIn(v["value"]), ...(note ? { note } : {}) });
  };
  return (
    <FormDialog {...p} title="実績を入れる" target={p.goal.title} go="入れる" rest={f.rest} onGo={go}>
      <Day f={f} name="occurred_on" label="いつの実績か" required today={p.today} />
      <Line
        f={f}
        name="value"
        label={`${latest ? "いまの値" : "足す数"}${p.goal.unit ? `（${p.goal.unit}）` : ""}`}
        required
        numeric
        hint={latest ? "この日の値として入れ直します" : "これまでの実績に足します"}
      />
      <Lines f={f} name="note" label="メモ" max={400} />
    </FormDialog>
  );
}

function DeclineForm(p: Send & { goal: GoalRow }) {
  return (
    <FormDialog
      {...p}
      title="この目標を断りますか"
      target={p.goal.title}
      go="断る"
      rest={p.error?.text ?? null}
      onGo={() => p.onGo({ answer: "decline" })}
    >
      <Note>配った人に「断られた」と出ます。目標は消えません。</Note>
    </FormDialog>
  );
}

export function ProgressForms({ form, ...rest }: Send & { form: ProgressForm }) {
  if (form.kind === "goal") return <GoalForm {...rest} />;
  if (form.kind === "entry") return <EntryForm {...rest} goal={form.goal} />;
  return <DeclineForm {...rest} goal={form.goal} />;
}
