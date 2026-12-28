"use client";
// 仮説と施策（K-2054）の小窓 4 つ：仮説を足す・直す／施策を足す・直す／効いたかを残す／チケットを足す。見た目だけ（送るのは呼ぶ側）
import { Radio, RadioGroup, type KOption } from "@/components/k";
import { ownerOf } from "./hyp-shape";
import type { HypBoard, HypItem, MeasureItem, Person } from "./answer";
import {
  Day,
  FormDialog,
  Line,
  Lines,
  Note,
  Pick,
  inText,
  numIn,
  textIn,
  useFields,
  type Body,
  type FormBase,
} from "./form-kit";
import type { FormOf } from "./ops";

const plain = (value: string, label: string): KOption => ({ value, label, look: { kind: "plain", name: label } });
const peopleOf = (people: readonly Person[], now: Person | null | undefined): KOption[] =>
  (now && !people.some((p) => p.id === now.id) ? [...people, now] : people).map((p) => ({
    value: p.id,
    label: p.name,
    look: p.ai ? { kind: "plain", name: p.name } : { kind: "person", id: p.id, name: p.name },
  }));
/** 目標の選び：終えた目標は、いま付いている時だけ出す */
const goalsOf = (board: HypBoard, now: string | undefined): KOption[] =>
  board.goals
    .filter((g) => g.ended_at === null || g.id === now)
    .map((g) => plain(g.id, [g.layer, g.title].filter(Boolean).join(" ／ ")));
/** 1 行に 1 つの字 → 並び（空の行は捨てる） */
const linesOf = (text: string | undefined): string[] =>
  (text ?? "")
    .split("\n")
    .map((s) => s.trim())
    .filter(Boolean);

interface Common extends FormBase {
  board: HypBoard;
}

const HYP_NUMS = ["baseline", "target", "m_budget_yen"] as const;

/** 口の断りの欄 measure.<鍵> を、小窓の欄 m_<鍵> に読み替える */
const measureFields = (e: FormBase["error"]): FormBase["error"] =>
  e && {
    ...e,
    fields: Object.fromEntries(Object.entries(e.fields).map(([k, v]) => [k.replace(/^measure\./u, "m_"), v])),
  };

export function HypForm(p: Common & { item?: HypItem; goalId?: string; need?: string; onGo: (body: Body) => void }) {
  const h = p.item;
  const f = useFields(
    {
      goal_id: h?.goal_id ?? p.goalId ?? "",
      need: h?.need ?? p.need ?? "",
      title: inText(h?.title),
      reason: inText(h?.reason),
      metric: inText(h?.metric),
      unit: inText(h?.unit),
      baseline: inText(h?.baseline),
      target: inText(h?.target),
      judge_on: inText(h?.judge_on),
      owner_id: inText(h?.owner?.id),
      learned: inText(h?.learned),
      m_title: "",
      m_budget_yen: "",
      m_starts_on: "",
      m_ends_on: "",
      m_steps: "",
    },
    measureFields(p.error),
  );
  const v = f.values;
  const today = p.board.today;
  const withMeasure = [v["m_title"], v["m_budget_yen"], v["m_starts_on"], v["m_ends_on"], v["m_steps"]].some(textIn);
  const go = () => {
    if (!f.check(["goal_id", "title", ...(!h && withMeasure ? ["m_title"] : [])], HYP_NUMS)) return;
    const owner = textIn(v["owner_id"]);
    const body: Body = {
      goal_id: v["goal_id"],
      title: textIn(v["title"]),
      need: textIn(v["need"]),
      reason: textIn(v["reason"]),
      metric: textIn(v["metric"]),
      unit: textIn(v["unit"]),
      baseline: numIn(v["baseline"]),
      target: numIn(v["target"]),
      judge_on: textIn(v["judge_on"]),
      ...(owner ? { owner_id: owner } : {}),
    };
    if (h) return p.onGo({ ...body, version: h.version, learned: textIn(v["learned"]) });
    const measure = {
      title: textIn(v["m_title"]),
      budget_yen: numIn(v["m_budget_yen"]),
      starts_on: textIn(v["m_starts_on"]),
      ends_on: textIn(v["m_ends_on"]),
      steps: linesOf(v["m_steps"]),
    };
    p.onGo({ ...body, ...(withMeasure ? { measure } : {}) });
  };
  return (
    <FormDialog {...p} title={h ? "仮説を直す" : "仮説を足す"} go={h ? "保存する" : "足す"} rest={f.rest} onGo={go}>
      <Pick f={f} name="goal_id" label="つながる目標" required options={goalsOf(p.board, h?.goal_id)} />
      <Line f={f} name="title" label="仮説" required max={200} hint="「〜すれば〜になる」の形で 1 つだけ" />
      <Line f={f} name="need" label="課題" max={200} hint="同じ字の課題は、木で 1 つにまとまります" />
      <Lines f={f} name="reason" label="なぜそう考えたか" max={2000} />
      <Line f={f} name="metric" label="見る数字" max={60} />
      <Line f={f} name="unit" label="単位" max={20} />
      <Line f={f} name="baseline" label="今の数" numeric />
      <Line f={f} name="target" label="目標の数" numeric />
      <Day f={f} name="judge_on" label="判定する日" today={today} />
      <Pick f={f} name="owner_id" label="担当" options={peopleOf(p.board.people, h?.owner)} />
      {h ? (
        <Lines f={f} name="learned" label="学び" max={2000} />
      ) : (
        <>
          <Note>試すことが決まっていれば、いっしょに入れます。あとからでも足せます。</Note>
          <Line f={f} name="m_title" label="施策（試すこと）" max={200} />
          <Line f={f} name="m_budget_yen" label="予算（円）" numeric />
          <Day f={f} name="m_starts_on" label="始める日" today={today} />
          <Day f={f} name="m_ends_on" label="終わる日" today={today} />
          <Lines f={f} name="m_steps" label="手順" hint="1 行に 1 つ。採るとチケットになります" />
        </>
      )}
    </FormDialog>
  );
}

const MEASURE_NUMS = ["budget_yen", "cost_yen"] as const;

export function MeasureForm(p: Common & { item: HypItem; measure?: MeasureItem; onGo: (body: Body) => void }) {
  const m = p.measure;
  const f = useFields(
    {
      title: inText(m?.title),
      owner_id: inText(m?.owner?.id ?? p.item.owner?.id),
      budget_yen: inText(m?.budget_yen),
      cost_yen: inText(m?.cost_yen),
      starts_on: inText(m?.starts_on),
      ends_on: inText(m?.ends_on),
      steps: "",
    },
    p.error,
  );
  const v = f.values;
  const go = () => {
    if (!f.check(["title"], MEASURE_NUMS)) return;
    const owner = textIn(v["owner_id"]);
    p.onGo({
      title: textIn(v["title"]),
      ...(owner ? { owner_id: owner } : {}),
      budget_yen: numIn(v["budget_yen"]),
      cost_yen: numIn(v["cost_yen"]),
      starts_on: textIn(v["starts_on"]),
      ends_on: textIn(v["ends_on"]),
      ...(m ? { version: m.version } : { steps: linesOf(v["steps"]) }),
    });
  };
  const stepsHint = p.item.adopted_at
    ? "1 行に 1 つ。足すとすぐチケットになります"
    : "1 行に 1 つ。採るとチケットになります";
  return (
    <FormDialog
      {...p}
      title={m ? "施策を直す" : "施策を足す"}
      target={p.item.title}
      go={m ? "保存する" : "足す"}
      rest={f.rest}
      onGo={go}
    >
      <Line f={f} name="title" label="施策（試すこと）" required max={200} />
      <Pick f={f} name="owner_id" label="担当" options={peopleOf(p.board.people, m?.owner ?? p.item.owner)} />
      <Line f={f} name="budget_yen" label="予算（円）" numeric />
      <Line f={f} name="cost_yen" label="使ったお金（円）" numeric />
      <Day f={f} name="starts_on" label="始める日" today={p.board.today} />
      <Day f={f} name="ends_on" label="終わる日" today={p.board.today} />
      {m ? null : <Lines f={f} name="steps" label="手順" hint={stepsHint} />}
    </FormDialog>
  );
}

const VERDICTS = [
  ["worked", "効いた"],
  ["failed", "効かなかった"],
  ["unknown", "分からない"],
] as const;
const CONFIDENCES = [plain("low", "低"), plain("middle", "中"), plain("high", "高")];

export function ResultForm(p: Common & { item: HypItem; onGo: (body: Body) => void }) {
  const h = p.item;
  const f = useFields(
    { verdict: "", value: "", confidence: "", sample_size: "", note: "", next_judge_on: "" },
    p.error,
  );
  const v = f.values;
  const go = () => {
    if (!f.check(["verdict"], ["value", "sample_size"])) return;
    p.onGo({
      version: h.version,
      verdict: v["verdict"],
      value: numIn(v["value"]),
      confidence: textIn(v["confidence"]),
      sample_size: numIn(v["sample_size"]),
      note: textIn(v["note"]),
      next_judge_on: textIn(v["next_judge_on"]),
    });
  };
  const missing = h.baseline === null || h.target === null;
  return (
    <FormDialog
      {...p}
      title="効いたかを残す"
      target={h.title}
      go="残す"
      rest={f.rest ?? f.errorOf("verdict")}
      onGo={go}
    >
      <RadioGroup legend="結果" name="verdict" value={v["verdict"] ?? ""} onValueChange={(x) => f.set("verdict", x)}>
        {VERDICTS.map(([value, label]) => (
          <Radio key={value} value={value}>
            {label}
          </Radio>
        ))}
      </RadioGroup>
      <Line
        f={f}
        name="value"
        label={`測った数${h.unit ? `（${h.unit}）` : ""}`}
        numeric
        hint={
          missing
            ? "仮説に「今の数」と「目標の数」を入れると、効き目を数えます"
            : "今の数から目標の数まで、どれだけ動いたかを数えます"
        }
      />
      <Pick f={f} name="confidence" label="確度" options={CONFIDENCES} />
      <Line f={f} name="sample_size" label="何件で確かめたか" numeric />
      <Lines f={f} name="note" label="分かったこと" max={2000} />
      <Day f={f} name="next_judge_on" label="次に判定する日" today={p.board.today} />
      <Note>前の判定は消えません。効かなかったものも残します。</Note>
    </FormDialog>
  );
}

export function TicketForm(p: Common & { item: HypItem; measure: MeasureItem; onGo: (body: Body) => void }) {
  const who = p.measure.owner ?? p.item.owner;
  const f = useFields(
    { title: "", assignee_id: ownerOf(who).id === "none" ? "" : ownerOf(who).id, due_on: "" },
    p.error,
  );
  const v = f.values;
  const go = () => {
    if (!f.check(["title"], [])) return;
    const to = textIn(v["assignee_id"]);
    p.onGo({ title: textIn(v["title"]), ...(to ? { assignee_id: to } : {}), due_on: textIn(v["due_on"]) });
  };
  return (
    <FormDialog {...p} title="チケットを足す" target={p.measure.title} go="足す" rest={f.rest} onGo={go}>
      <Line f={f} name="title" label="チケットの題" required max={200} />
      <Pick f={f} name="assignee_id" label="担当" options={peopleOf(p.board.people, who)} />
      <Day f={f} name="due_on" label="期限" today={p.board.today} />
    </FormDialog>
  );
}

/** 開いている小窓 1 つ */
export function HypForms(p: Common & { form: FormOf; onGo: (body: Body) => void }) {
  const { form, ...rest } = p;
  if (form.kind === "hyp")
    return (
      <HypForm
        {...rest}
        {...(form.item ? { item: form.item } : {})}
        {...(form.goalId ? { goalId: form.goalId } : {})}
        {...(form.need ? { need: form.need } : {})}
      />
    );
  if (form.kind === "measure")
    return <MeasureForm {...rest} item={form.item} {...(form.measure ? { measure: form.measure } : {})} />;
  if (form.kind === "result") return <ResultForm {...rest} item={form.item} />;
  return <TicketForm {...rest} item={form.item} measure={form.measure} />;
}
