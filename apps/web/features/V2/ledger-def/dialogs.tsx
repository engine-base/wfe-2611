"use client";
// 台帳の形の小窓 3 つ（K-2064）：台帳を足す・段階を足す（名前を変える）・追加項目を足す。
//   外枠と欄はチケットの設定の「足す」小窓と同じ部品（features/F9/settings/settings-dialogs.tsx の AddDialog）。下見と本体が同じ物を使う。
//   入れた値は小窓が持ち、名前・選び肢の誤りはここで断る。口は呼ばない（決めた値を入れ物に渡す）
import { useState } from "react";
import {
  Button,
  Checkbox,
  ColorPick,
  KSelect,
  TextField,
  type ColorKey,
  type ColorLook,
  type KOption,
} from "@/components/k";
import { AddDialog } from "@/features/F9/settings/settings-dialogs";
import { Note } from "@/features/V2/parts";
import type { LedgerGroup } from "@/features/V2/records/ledgers";
import { cleanName, cleanOptions, nameError, optionsError } from "./names";
import { OptionNames } from "./option-names";
import type { LedgerTypeA } from "./to-view";

/** グループにひも付けない台帳の、選ぶ欄の値 */
const ALL = "all";
/** 色は to-view.ts が colorOf で決めた鍵 */
const groupLook = (name: string, color: ColorKey): ColorLook => ({ kind: "group", name, color });

// ---------------------------------------------------------------- 台帳を足す
export interface LedgerAddValues {
  name: string;
  /** 置くグループの id（null＝会社の全部で使う台帳） */
  group: string | null;
}
export interface LedgerAddProps {
  /** 選べるグループ（会社のいちばん上は入れない。会社の全部は小窓が足す） */
  groups: readonly LedgerGroup[];
  /** グループの読み方：読んでいる・読めた・読めない（読めなくても会社の全部には足せる） */
  groupsState?: "loading" | "ok" | "failed";
  onGroupsRetry?: () => void;
  /** 最初に選んでおくグループ */
  group: string | null;
  nameMax: number;
  /** 保存していない変更が在る（足すと捨てる事を知らせる） */
  unsaved?: boolean;
  busy?: boolean;
  /** 口の断り（小窓の上の赤い箱） */
  notice?: string | undefined;
  onAdd: (v: LedgerAddValues) => void;
  onClose: () => void;
}

export function LedgerAddDialog(p: LedgerAddProps) {
  const [name, setName] = useState("");
  const [group, setGroup] = useState(p.group ?? ALL);
  const [error, setError] = useState<string | undefined>(undefined);
  const [groupError, setGroupError] = useState<string | undefined>(undefined);
  const state = p.groupsState ?? "ok";
  const options: KOption[] = [
    ...p.groups.map((g): KOption => ({
      value: g.id,
      label: g.name,
      look: groupLook(g.name, g.color),
    })),
    { value: ALL, label: "会社の全部で使う台帳", look: { kind: "plain", name: "会社の全部で使う台帳" } },
  ];
  // 選んだグループの行がまだ無い間は、会社の全部に黙って替えずに空で出す
  const known = options.some((o) => o.value === group);
  const submit = (): void => {
    const bad = nameError(name, [], p.nameMax);
    setError(bad);
    setGroupError(known ? undefined : "グループを選んでください");
    if (bad || !known) return;
    p.onAdd({ name: cleanName(name), group: group === ALL ? null : group });
  };
  return (
    <AddDialog open title="台帳を足す" notice={p.notice} busy={p.busy === true} onSubmit={submit} onClose={p.onClose}>
      <TextField
        label="名前"
        name="ledger_name"
        value={name}
        required
        placeholder="例：案件"
        error={error}
        onChange={(e) => setName(e.target.value)}
      />
      <KSelect
        label="どのグループの台帳にするか"
        name="ledger_scope"
        options={options}
        value={known ? group : null}
        placeholder={state === "loading" ? "読んでいます" : "選んでください"}
        onChange={(v) => (v ? setGroup(v) : undefined)}
        error={
          state === "failed" ? "グループを読めませんでした。読み直すと選べます" : known ? null : (groupError ?? null)
        }
      />
      {state === "failed" && p.onGroupsRetry ? (
        <Button variant="outlined" size="sm" onClick={p.onGroupsRetry}>
          グループをもう一度読む
        </Button>
      ) : null}
      <Note>段階と項目は、足した後にこの画面で決めます。</Note>
      {p.unsaved ? (
        <Note>いま見ている台帳の、保存していない変更は消えます。残すなら、先に保存してください。</Note>
      ) : null}
    </AddDialog>
  );
}

// ---------------------------------------------------------------- 段階を足す・名前を変える
export interface StageValues {
  name: string;
  color: ColorKey;
  /** 終わりの段階か（受注・失注・納品 など） */
  done: boolean;
}
export interface StageDialogProps {
  /** 直す段階の今の値（無ければ足す） */
  init?: StageValues;
  /** 同じ台帳の、ほかの段階の名前 */
  taken: readonly string[];
  nameMax: number;
  onDone: (v: StageValues) => void;
  onClose: () => void;
}

export function StageDialog(p: StageDialogProps) {
  const [v, setV] = useState<StageValues>(p.init ?? { name: "", color: "gray", done: false });
  const [error, setError] = useState<string | undefined>(undefined);
  const submit = (): void => {
    const bad = nameError(v.name, p.taken, p.nameMax);
    setError(bad);
    if (!bad) p.onDone({ ...v, name: cleanName(v.name) });
  };
  return (
    <AddDialog
      open
      title={p.init ? `段階「${p.init.name}」の名前を変える` : "段階を足す"}
      busy={false}
      {...(p.init ? { submitLabel: "決める" } : {})}
      onSubmit={submit}
      onClose={p.onClose}
    >
      <TextField
        label="名前"
        name="stage_name"
        value={v.name}
        required
        error={error}
        onChange={(e) => setV({ ...v, name: e.target.value })}
      />
      <ColorPick
        value={v.color}
        name="stage_color"
        lookOf={(color) => ({ kind: "stage", name: v.name, color })}
        onChange={(color) => setV({ ...v, color })}
      />
      <Checkbox name="stage_done" checked={v.done} onChange={(e) => setV({ ...v, done: e.target.checked })}>
        終わりの段階にする（受注・納品のように、その先が無い段階）
      </Checkbox>
      <Note>「保存する」を押すと、台帳に反映されます。</Note>
    </AddDialog>
  );
}

// ---------------------------------------------------------------- 追加項目を足す
export interface FieldValues {
  name: string;
  /** 種類の鍵（口の meta.field_types の key） */
  type: string;
  required: boolean;
  /** 選び肢（選び肢を持つ種類の時だけ。ほかは null） */
  options: readonly string[] | null;
}
export interface FieldDialogProps {
  /** 足せる種類（口の meta.field_types のまま） */
  types: readonly LedgerTypeA[];
  taken: readonly string[];
  nameMax: number;
  optionMax: number;
  optionChars: number;
  onDone: (v: FieldValues) => void;
  onClose: () => void;
}

export function FieldDialog(p: FieldDialogProps) {
  const [name, setName] = useState("");
  const [typeKey, setTypeKey] = useState(p.types[0]?.key ?? "");
  const [required, setRequired] = useState(false);
  const [options, setOptions] = useState<readonly string[]>([""]);
  const [errors, setErrors] = useState<{ name?: string | undefined; options?: string | undefined }>({});
  const type = p.types.find((t) => t.key === typeKey);
  const submit = (): void => {
    if (!type) return;
    const bad = {
      name: nameError(name, p.taken, p.nameMax),
      options: type.has_options ? optionsError(options, p.optionMax, p.optionChars) : undefined,
    };
    setErrors(bad);
    if (bad.name || bad.options) return;
    p.onDone({
      name: cleanName(name),
      type: type.key,
      required,
      options: type.has_options ? cleanOptions(options) : null,
    });
  };
  return (
    <AddDialog open title="追加項目を足す" busy={false} onSubmit={submit} onClose={p.onClose}>
      <TextField
        label="名前"
        name="field_name"
        value={name}
        required
        placeholder="例：次の連絡日"
        error={errors.name}
        onChange={(e) => setName(e.target.value)}
      />
      <KSelect
        label="種類"
        name="field_type"
        options={p.types.map((t) => ({ value: t.key, label: t.label, look: { kind: "plain", name: t.label } }))}
        value={typeKey}
        onChange={(v) => (v ? setTypeKey(v) : undefined)}
      />
      {type?.has_options ? <OptionNames options={options} error={errors.options} onChange={setOptions} /> : null}
      <Checkbox name="field_required" checked={required} onChange={(e) => setRequired(e.target.checked)}>
        必須にする
      </Checkbox>
      <Note>種類は後から変えられません。「保存する」を押すと、台帳に反映されます。</Note>
    </AddDialog>
  );
}
