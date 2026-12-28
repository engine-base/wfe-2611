"use client";
// 目標の配分の「変える」「足す」の小窓（K-2003・K-2053）。見た目とその場の欄の値だけ（口を呼ばない）。
//   部品の決まり：いつ＝表や一覧の行の「変える」、区画の下の「足す」「作る」を押した時／形＝選ぶ欄と入力の欄の小窓（枠は目標の小窓と同じ FormWindow）／
//   押した後＝答えを待つ間は押せず、通れば小窓が閉じてその行が替わる・断られたら開いたまま訳を出す・「やめる」は何も変えずに閉じる。
import { useState } from "react";
import { Select, TextField } from "@/components/k";
import { FormWindow, type DialogBase } from "@/features/V2/goals/dialogs";
import { ROLL_CHOICES, readNumber, type Choice, type RollKey } from "@/features/V2/goals/goal-form";
import type { DownTo, HandMode, ShowTo, SideTo } from "@/features/V2/goals/answer";
import { SHOW_TEXT } from "@/features/V2/goals/goal-shape";
import { Note } from "@/features/V2/parts";
import type { ConversionRow, LinkDraft, ModeRow, UnitDraft, VisibilityRow } from "./views";

export const DOWN_TEXT: Readonly<Record<DownTo, string>> = {
  all: "全部",
  groups: "下のグループまで",
  members: "個人まで",
  ai: "自分のAI",
  none: "見せない",
};
export const SIDE_TEXT: Readonly<Record<SideTo, string>> = { show: "見せる（引き継ぎのため）", hide: "見せない" };
export const MODE_TEXT: Readonly<Record<HandMode, string>> = { agree: "合意を取る", direct: "そのまま指示" };
const USUAL = "usual";

const optionsOf = (names: Readonly<Record<string, string>>): Choice[] =>
  Object.entries(names).map(([value, label]) => ({ value, label }));

/** 見せる範囲を変える（層 1 つ分）。個人と自分のAI の層は「見せる相手」だけを持つ */
export function VisibilityDialog({
  row,
  onSave,
  ...base
}: DialogBase & { row: VisibilityRow; onSave: (row: VisibilityRow) => void }) {
  const [draft, setDraft] = useState(row);
  return (
    <FormWindow
      {...base}
      title="見せる範囲を変える"
      subtitle={`層：${row.layer}`}
      go="保存する"
      onGo={() => onSave(draft)}
    >
      <Select
        label="この層の目標を見せる相手"
        name="vis-show"
        options={optionsOf(SHOW_TEXT)}
        value={draft.showTo}
        onValueChange={(v) => setDraft({ ...draft, showTo: (v as ShowTo | null) ?? row.showTo })}
      />
      {row.down ? (
        <Select
          label="下をどこまで見るか"
          name="vis-down"
          options={optionsOf(DOWN_TEXT)}
          value={draft.down}
          onValueChange={(v) => setDraft({ ...draft, down: (v as DownTo | null) ?? row.down })}
        />
      ) : null}
      {row.side ? (
        <Select
          label="横（同じ層のほかの人）"
          name="vis-side"
          options={optionsOf(SIDE_TEXT)}
          value={draft.side}
          onValueChange={(v) => setDraft({ ...draft, side: (v as SideTo | null) ?? row.side })}
        />
      ) : null}
      <Note>目標 1 本ごとの「見せる相手」は、ここで決めた範囲より広くはできません。</Note>
    </FormWindow>
  );
}

/** 単位の変換を足す・変える（row が無ければ、つなぐ下の目標を選んで足す） */
export function ConversionDialog({
  from,
  row,
  linkable,
  onSave,
  ...base
}: DialogBase & {
  /** 上の目標（配っている目標）の字 */
  from: string;
  row: ConversionRow | undefined;
  linkable: readonly Choice[];
  onSave: (draft: LinkDraft) => void;
}) {
  const [goal, setGoal] = useState(row?.id ?? "");
  const [roll, setRoll] = useState<RollKey>(row?.roll ?? "convert");
  const [factor, setFactor] = useState(row?.factor ?? "");
  const [note, setNote] = useState(row?.note ?? "");
  const [bad, setBad] = useState<{ goal?: string; factor?: string }>({});
  const save = () => {
    const n = readNumber(factor);
    const errors = {
      ...(goal === "" ? { goal: "下の目標を選んでください" } : {}),
      ...(roll === "convert" && !(n && n > 0) ? { factor: "0 より大きい数で入れてください" } : {}),
    };
    setBad(errors);
    if (Object.keys(errors).length === 0)
      onSave({ goal, roll, factor: roll === "convert" && n ? n : null, note: note.trim() });
  };
  return (
    <FormWindow
      {...base}
      title={row ? "単位の変換を変える" : "単位の変換を足す"}
      subtitle="上の目標と下の目標で単位が違う時の、つなぎ方を決めます"
      go={row ? "保存する" : "足す"}
      onGo={save}
    >
      <Note>{`上の目標：${from}`}</Note>
      {row ? (
        <Note>{`下の目標：${row.to}`}</Note>
      ) : (
        <Select
          label="下の目標（まだどこにもつながっていない目標）"
          name="conv-goal"
          options={linkable.map((c) => ({ ...c }))}
          value={goal === "" ? null : goal}
          error={bad.goal}
          onValueChange={(v) => setGoal(v ?? "")}
        />
      )}
      <Select
        label="つなぎ方"
        name="conv-join"
        options={ROLL_CHOICES.map((c) => ({ ...c }))}
        value={roll}
        onValueChange={(v) => setRoll((v as RollKey | null) ?? roll)}
      />
      {roll === "convert" ? (
        <TextField
          label="下の 1 が、上の いくつ に当たるか"
          name="conv-factor"
          inputMode="decimal"
          value={factor}
          error={bad.factor}
          placeholder="例：受注 1 件 ＝ 1200000 円なら 1200000"
          onChange={(e) => setFactor(e.target.value)}
        />
      ) : null}
      <TextField
        label={roll === "none" ? "つなぐ仮説" : "変換の訳"}
        name="conv-text"
        maxLength={200}
        value={note}
        onChange={(e) => setNote(e.target.value)}
        placeholder={roll === "none" ? "例：成約率 2.6% の仮説でつなぐ" : "例：平均単価 1,200,000 円 × 件数"}
      />
      <Note>
        「変換して足す」は下の実績を式で上の単位に直して積み上げます。「足さない」は数を足さず、仮説でつなぐだけです。
      </Note>
    </FormWindow>
  );
}

/** 配り方を変える（層の間 1 つ分）と、この目標だけの配り方 */
export function ModeDialog({
  row,
  thisGoal,
  goalEditable,
  onSave,
  ...base
}: DialogBase & {
  row: ModeRow;
  /** この目標だけの決め（無ければいつもの配り方） */
  thisGoal: HandMode | null;
  goalEditable: boolean;
  onSave: (v: { base: HandMode; thisGoal: HandMode | null }) => void;
}) {
  const [usual, setUsual] = useState<HandMode>(row.base);
  const [only, setOnly] = useState<string>(thisGoal ?? USUAL);
  return (
    <FormWindow
      {...base}
      title="配り方を変える"
      subtitle={row.path}
      go="保存する"
      onGo={() => onSave({ base: usual, thisGoal: only === USUAL ? null : (only as HandMode) })}
    >
      <Select
        label="いつもの配り方"
        name="mode-base"
        options={optionsOf(MODE_TEXT)}
        value={usual}
        disabled={!row.editable}
        {...(row.editable ? {} : { description: "いつもの配り方を変えられるのは管理者です" })}
        onValueChange={(v) => setUsual((v as HandMode | null) ?? row.base)}
      />
      {goalEditable ? (
        <Select
          label="この目標だけの配り方"
          name="mode-this"
          options={[{ value: USUAL, label: "いつもの配り方のまま" }, ...optionsOf(MODE_TEXT)]}
          value={only}
          onValueChange={(v) => setOnly(v ?? USUAL)}
        />
      ) : null}
      <Note>
        「合意を取る」は相手が受けるまで合意待ちになります。「そのまま指示」はすぐ成立します。この目標だけの配り方は、この目標から配る全部の相手に効きます。
      </Note>
    </FormWindow>
  );
}

/** 層を足す */
export function LayerDialog({ onSave, ...base }: DialogBase & { onSave: (name: string) => void }) {
  const [name, setName] = useState("");
  const [bad, setBad] = useState<string | null>(null);
  const save = () => (name.trim() === "" ? setBad("層の名前を入れてください") : onSave(name.trim()));
  return (
    <FormWindow
      {...base}
      title="層を足す"
      subtitle="足した層にも、同じ配分と見せる範囲の設定が付きます"
      go="足す"
      onGo={save}
    >
      <TextField
        label="層の名前"
        name="layer-name"
        required
        placeholder="例：チーム、拠点、プロジェクト"
        value={name}
        error={bad}
        onChange={(e) => setName(e.target.value)}
      />
      <Note>
        層の数は決まっていません。会社の形に合わせて足せます。どのグループをこの層に置くかは、メンバーの「グループと権限」で決めます。
      </Note>
    </FormWindow>
  );
}

/** 単位を作る */
export function UnitDialog({ onSave, ...base }: DialogBase & { onSave: (unit: UnitDraft) => void }) {
  const [label, setLabel] = useState("");
  const [symbol, setSymbol] = useState("");
  const [digits, setDigits] = useState("0");
  const [bad, setBad] = useState<{ label?: string; digits?: string }>({});
  const save = () => {
    const n = readNumber(digits) ?? 0;
    const errors = {
      ...(label.trim() === "" ? { label: "単位の名前を入れてください" } : {}),
      ...(Number.isInteger(n) && n >= 0 && n <= 6 ? {} : { digits: "0〜6 の整数で入れてください" }),
    };
    setBad(errors);
    if (Object.keys(errors).length === 0) onSave({ label: label.trim(), symbol: symbol.trim(), decimals: n });
  };
  return (
    <FormWindow {...base} title="単位を作る" subtitle="単位は会社ごとに作れます" go="作る" onGo={save}>
      <TextField
        label="名前"
        name="unit-name"
        required
        maxLength={20}
        placeholder="例：面談、レビュー、リード"
        value={label}
        error={bad.label}
        onChange={(e) => setLabel(e.target.value)}
      />
      <TextField
        label="記号"
        name="unit-mark"
        maxLength={20}
        placeholder="例：件、回、人"
        value={symbol}
        onChange={(e) => setSymbol(e.target.value)}
      />
      <TextField
        label="小数の桁"
        name="unit-digits"
        inputMode="numeric"
        value={digits}
        error={bad.digits}
        onChange={(e) => setDigits(e.target.value)}
      />
    </FormWindow>
  );
}
