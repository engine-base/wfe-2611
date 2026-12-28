"use client";
// 目標の小窓（K-2053）：目標を足す・直す・実績を入れる・見せる相手を変える。見た目だけ（口を呼ばない）。
//   いつ出すか：題の横の「目標を足す」、木の行の「＋」「…」、右の面の「実績を入れる」を押した時。
//   どの形で出すか：欄の小窓（やめる・送る物の 2 つ）。欄の訳は欄の下・全体の訳は小窓の下に出す。
//   押した後：答えを待つ間は送る物を押せない。通れば閉じ、断られたら開いたまま訳を出す
import { useState, type ReactNode } from "react";
import { Button, DateField, Dialog, Radio, RadioGroup, Row, Select, TextArea, TextField } from "@/components/k";
import { Item, List, Note, Stack } from "@/features/V2/parts";
import { onClosed } from "@/features/V2/soon";
import type { GoalEntry, GoalRow, ShowTo } from "./answer";
import {
  FILL_CHOICES,
  NO_PARENT,
  ROLL_CHOICES,
  checkForm,
  readNumber,
  showChoices,
  type Choice,
  type FillKey,
  type FormErrors,
  type GoalForm,
  type RollKey,
} from "./goal-form";
import { numText } from "./goal-shape";

export interface DialogBase {
  busy: boolean;
  /** 口が断った訳（全体の 1 行） */
  error?: string | undefined;
  onClose: () => void;
}

/** 欄の小窓の枠：題・補足・欄・訳・やめると送る物 */
export function FormWindow({
  title,
  subtitle,
  go,
  onGo,
  children,
  busy,
  error,
  onClose,
}: DialogBase & { title: string; subtitle?: string; go: string; onGo: () => void; children: ReactNode }) {
  return (
    <Dialog
      open
      onOpenChange={onClosed(onClose)}
      title={title}
      {...(subtitle ? { subtitle } : {})}
      actions={
        <>
          <Button variant="ghost" onClick={onClose} disabled={busy}>
            やめる
          </Button>
          <Button onClick={onGo} loading={busy}>
            {go}
          </Button>
        </>
      }
    >
      <Stack>
        {children}
        {error ? (
          <p className="k-err" role="alert">
            {error}
          </p>
        ) : null}
      </Stack>
    </Dialog>
  );
}

const opts = (cs: readonly Choice[]) => cs.map((c) => ({ value: c.value, label: c.label }));

/** 目標を足す・直す。owners を渡さない時（直す）は、持ち主・数・期間の欄を出さない */
export function GoalFormDialog({
  title,
  target,
  init,
  owners,
  parents,
  units,
  today,
  onGo,
  ...base
}: DialogBase & {
  title: string;
  target?: string;
  init: GoalForm;
  owners?: readonly Choice[];
  parents: readonly Choice[];
  units: readonly string[];
  today: string;
  onGo: (form: GoalForm) => void;
}) {
  const [f, setF] = useState(init);
  const [bad, setBad] = useState<FormErrors>({});
  const put = (p: Partial<GoalForm>) => setF({ ...f, ...p });
  const linked = f.parent !== NO_PARENT;
  const go = () => {
    const errors = checkForm(f);
    setBad(errors);
    if (Object.keys(errors).length === 0) onGo(f);
  };
  return (
    <FormWindow
      {...base}
      title={title}
      {...(target ? { subtitle: target } : {})}
      go={owners ? "足す" : "直す"}
      onGo={go}
    >
      <TextField
        label="目標"
        name="title"
        required
        maxLength={80}
        placeholder="例：受注、納期遵守、新規のお客様"
        value={f.title}
        error={bad.title}
        onChange={(e) => put({ title: e.target.value })}
      />
      {owners ? (
        <>
          <Select
            label="だれの目標か"
            name="owner"
            options={opts(owners)}
            value={f.owner}
            onValueChange={(v) => put({ owner: v ?? f.owner })}
          />
          <TextField
            label="目標値"
            name="target"
            inputMode="decimal"
            value={f.target}
            error={bad.target}
            description="まだ決まっていなければ空のままにできます"
            onChange={(e) => put({ target: e.target.value })}
          />
          <TextField
            label="単位"
            name="unit"
            maxLength={20}
            value={f.unit}
            placeholder="例：件、円、%"
            description={
              units.length > 0
                ? `この会社の単位：${units.join("・")}（無ければ新しく作ります）`
                : "無ければ新しく作ります"
            }
            onChange={(e) => put({ unit: e.target.value })}
          />
          <Row>
            <DateField
              label="始まり"
              name="from"
              value={f.from}
              today={today}
              clearable
              onChange={(from) => put({ from })}
            />
            <DateField
              label="終わり"
              name="to"
              value={f.to}
              today={today}
              clearable
              error={bad.to ?? null}
              onChange={(to) => put({ to })}
            />
          </Row>
        </>
      ) : null}
      <TextArea
        label="なぜこの目標か"
        name="why"
        value={f.why}
        maxLength={1000}
        onChange={(e) => put({ why: e.target.value })}
      />
      <Select
        label="実績の入れ方"
        name="fill"
        options={opts(FILL_CHOICES)}
        value={f.fill}
        onValueChange={(v) => put({ fill: (v ?? f.fill) as FillKey })}
      />
      <Select
        label="上の目標"
        name="parent"
        options={opts(parents)}
        value={f.parent}
        onValueChange={(v) => put({ parent: v ?? f.parent })}
      />
      {linked ? (
        <Select
          label="上への積み上げ方"
          name="roll"
          options={opts(ROLL_CHOICES)}
          value={f.roll}
          description="単位が違う時は「変換して足す」か「足さない」を選びます"
          onValueChange={(v) => put({ roll: (v ?? f.roll) as RollKey })}
        />
      ) : null}
      {linked && f.roll === "convert" ? (
        <TextField
          label="下の 1 が、上の いくつ に当たるか"
          name="factor"
          inputMode="decimal"
          value={f.factor}
          error={bad.factor}
          placeholder="例：1 件 ＝ 1200000 円なら 1200000"
          onChange={(e) => put({ factor: e.target.value })}
        />
      ) : null}
      {linked ? (
        <TextField
          label="つなぎ方の覚え書き"
          name="note"
          maxLength={200}
          value={f.note}
          onChange={(e) => put({ note: e.target.value })}
        />
      ) : null}
      {owners ? null : <Note>目標値・単位・期間は「改訂する」で変えます。前の版が残ります。</Note>}
    </FormWindow>
  );
}

/** 実績を入れる。入れた記録を下に出し、取り消せる */
export function EntryDialog({
  row,
  today,
  entries,
  onGo,
  onRemove,
  ...base
}: DialogBase & {
  row: GoalRow;
  today: string;
  /** undefined＝読んでいる */
  entries: readonly GoalEntry[] | undefined;
  onGo: (v: { occurred_on: string; value: number; note?: string }) => void;
  onRemove: (id: string) => void;
}) {
  const [day, setDay] = useState(today);
  const [value, setValue] = useState("");
  const [note, setNote] = useState("");
  const [bad, setBad] = useState<{ day?: string; value?: string }>({});
  const go = () => {
    const n = readNumber(value);
    const errors = {
      ...(typeof n === "number" ? {} : { value: "数で入れてください" }),
      ...(day > today ? { day: "今日より先の日には入れられません" } : {}),
    };
    setBad(errors);
    if (typeof n !== "number" || day > today) return;
    onGo({ occurred_on: day, value: n, ...(note.trim() ? { note: note.trim() } : {}) });
  };
  const level = row.entry_mode === "latest";
  return (
    <FormWindow
      {...base}
      title="実績を入れる"
      subtitle={`${row.title} · いま ${numText(row.actual_value, row.unit, row.decimals)} ／ ${numText(row.target_value, row.unit, row.decimals)}`}
      go="入れる"
      onGo={go}
    >
      <TextField
        label={`${level ? "いまの数" : "足す数"}${row.unit ? `（${row.unit}）` : ""}`}
        name="value"
        inputMode="decimal"
        required
        value={value}
        error={bad.value}
        description={
          level
            ? "いまの数を入れると、前の数と入れ替わります"
            : "その日に進んだ分だけを入れます。上の目標にも積み上がります"
        }
        onChange={(e) => setValue(e.target.value)}
      />
      <DateField
        label="いつ"
        name="day"
        value={day}
        today={today}
        error={bad.day ?? null}
        onChange={(d) => setDay(d ?? today)}
      />
      <TextField label="覚え書き" name="note" maxLength={400} value={note} onChange={(e) => setNote(e.target.value)} />
      {entries === undefined ? <Note>前に入れた分を読んでいます。</Note> : null}
      {entries && entries.length > 0 ? (
        <List label="前に入れた分">
          {entries.map((e) => (
            <Item
              key={e.id}
              title={numText(e.value, row.unit, row.decimals)}
              note={[e.occurred_on, e.by, e.note].filter(Boolean).join(" · ")}
              {...(e.can_remove
                ? {
                    side: (
                      <Button
                        size="sm"
                        variant="ghost"
                        disabled={base.busy}
                        aria-label={`${e.occurred_on} の ${numText(e.value, row.unit, row.decimals)} を取り消す`}
                        onClick={() => onRemove(e.id)}
                      >
                        取り消す
                      </Button>
                    ),
                  }
                : {})}
            />
          ))}
        </List>
      ) : null}
    </FormWindow>
  );
}

/** 目標 1 本の見せる相手（層の決まりより広くはできない） */
export function ShowDialog({
  target,
  now,
  rule,
  onGo,
  ...base
}: DialogBase & { target: string; now: ShowTo | null; rule: ShowTo; onGo: (show: ShowTo | null) => void }) {
  const [value, setValue] = useState<string>(now ?? "");
  return (
    <FormWindow
      {...base}
      title="見せる相手を変える"
      subtitle={target}
      go="変える"
      onGo={() => onGo(value === "" ? null : (value as ShowTo))}
    >
      <RadioGroup legend="この目標を見せる相手" name="show" value={value} onValueChange={setValue}>
        {showChoices(rule).map((c) => (
          <Radio key={c.value} value={c.value}>
            {c.label}
          </Radio>
        ))}
      </RadioGroup>
      <Note>層で決めた範囲より広くはできません。層の決まりは「目標の配分」の「見せる範囲」で変えます。</Note>
    </FormWindow>
  );
}
