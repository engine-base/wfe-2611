"use client";
// 運営：配るもの の「作る」の小窓（K-2011）。見た目だけ（値と口は props だけ）。
//   頭のボタン「スキルを作る」「くり返すチケットのひな形を作る」「テンプレを作る」「目標スキルを作る」が同じ小窓を開き、種類ごとに使う欄だけを出す。
//   作った物は下書きの行（版「v1（下書き）」）になり、行の「版を出す」（スキルは中身の小窓の下）で配る。誤りは欄の下
import { Callout, Checkbox, Radio, RadioGroup, Select, TextArea, TextField } from "@/components/k";
import { Stack } from "@/features/V2/parts";
import { type AbilityOut, type PlanKey, type PlanName } from "./abilities";
import { FormDialog } from "./form-dialog";
import { type CreateDraft, type CreateErrors, type CreateKind } from "./forms";

export interface CreateDialogProps {
  draft: CreateDraft;
  errors?: CreateErrors | undefined;
  /** 配るプランの印の並び（「プランの定義」のとおり） */
  plans: readonly PlanName[];
  /** ひな形の「使うスキル」で選べるスキルの名前 */
  abilityNames: readonly string[];
  onChange?: ((next: CreateDraft) => void) | undefined;
  onSave: (() => void) | undefined;
  onClose: (() => void) | undefined;
}

/** 種類ごとの字：小窓の題・名前の欄・すること等の欄（無い種類は出さない） */
const COPY: Record<CreateKind, { title: string; name: string; text?: string; sub: string }> = {
  abilities: {
    title: "スキルを作る",
    name: "スキルの名前",
    text: "すること（1 行）",
    sub: "自分のAIがチケットに対して実行できる事を 1 つ作ります",
  },
  duties: {
    title: "くり返すチケットのひな形を作る",
    name: "ひな形の名前",
    sub: "決まった時にくり返すチケットの、出来合いの形を 1 つ作ります",
  },
  templates: {
    title: "テンプレを作る",
    name: "テンプレの名前",
    text: "使いみち",
    sub: "スキルが作る物の書式を 1 つ作ります",
  },
  skills: {
    title: "目標スキルを作る",
    name: "目標スキルの名前",
    text: "何を決めるか",
    sub: "目標の立て方の型を 1 つ作ります",
  },
};

const OUT_ORDER: readonly AbilityOut[] = ["inside", "approval"];
const OUT_COPY: Record<AbilityOut, { label: string; hint: string }> = {
  inside: { label: "外に出ない", hint: "チケットを作る・台帳に入れる など。承認なしで実行できます" },
  approval: { label: "外に出る（承認が要る）", hint: "メールを送る・請求書を作る など。実行の前に人の承認を挟みます" },
};

/** スキルだけの欄：手順の決まり・外に出るか・要るログイン情報 */
function AbilityFields({ p }: { p: CreateDialogProps }) {
  const d = p.draft;
  return (
    <>
      <TextArea
        label="手順の決まり"
        hint="1 行に 1 つ"
        name="create-steps"
        required
        value={d.extra}
        error={p.errors?.extra}
        onChange={(e) => p.onChange?.({ ...d, extra: e.target.value })}
      />
      <RadioGroup
        legend="外に出るか"
        name="create-out"
        value={d.out}
        onValueChange={(v) => p.onChange?.({ ...d, out: v === "approval" ? "approval" : "inside" })}
      >
        {OUT_ORDER.map((o) => (
          <Radio key={o} value={o} description={OUT_COPY[o].hint}>
            {OUT_COPY[o].label}
          </Radio>
        ))}
      </RadioGroup>
      <TextField
        label="要るログイン情報"
        hint="要らなければ空のまま"
        name="create-login"
        description="利用者が預けたログイン情報で、自分のAIが操作するサービスの名前（Gmail など）"
        value={d.login}
        onChange={(e) => p.onChange?.({ ...d, login: e.target.value })}
      />
    </>
  );
}

/** 配るプランの印（1 つ以上） */
function PlanChecks({ p }: { p: CreateDialogProps }) {
  const d = p.draft;
  const toggle = (key: PlanKey, on: boolean): void =>
    p.onChange?.({ ...d, plans: p.plans.map((x) => x.key).filter((k) => (k === key ? on : d.plans.includes(k))) });
  return (
    // 丸い選択の組（本体の RadioGroup）と同じ枠と見出し。中身は四角い選択
    <fieldset className="k-choice-group">
      <legend>配るプラン</legend>
      {p.plans.map((x) => (
        <Checkbox
          key={x.key}
          name={`create-plan-${x.key}`}
          checked={d.plans.includes(x.key)}
          onChange={(e) => toggle(x.key, e.target.checked)}
        >
          {x.name}
        </Checkbox>
      ))}
      {p.errors?.plans ? <Callout tone="danger">{p.errors.plans}</Callout> : null}
    </fieldset>
  );
}

export function CreateDialog(p: CreateDialogProps) {
  const d = p.draft;
  const copy = COPY[d.kind];
  return (
    <FormDialog
      wide={d.kind === "abilities"}
      title={copy.title}
      subtitle={`${copy.sub}。作った物は下書きになり、版を出すと配られます`}
      saveLabel="下書きを作る"
      onSave={p.onSave}
      onClose={p.onClose}
    >
      <Stack>
        <TextField
          label={copy.name}
          name="create-name"
          required
          value={d.name}
          error={p.errors?.name}
          onChange={(e) => p.onChange?.({ ...d, name: e.target.value })}
        />
        {d.kind === "skills" ? (
          <TextField
            label="業種"
            name="create-industry"
            required
            value={d.extra}
            error={p.errors?.extra}
            onChange={(e) => p.onChange?.({ ...d, extra: e.target.value })}
          />
        ) : null}
        {d.kind === "duties" ? (
          <Select
            label="使うスキル"
            name="create-ability"
            required
            options={p.abilityNames.map((n) => ({ value: n, label: n }))}
            value={d.extra === "" ? null : d.extra}
            error={p.errors?.extra}
            onValueChange={(v) => p.onChange?.({ ...d, extra: v ?? "" })}
          />
        ) : null}
        {copy.text ? (
          <TextField
            label={copy.text}
            name="create-text"
            required
            value={d.text}
            error={p.errors?.text}
            onChange={(e) => p.onChange?.({ ...d, text: e.target.value })}
          />
        ) : null}
        {d.kind === "abilities" ? <AbilityFields p={p} /> : null}
        <PlanChecks p={p} />
      </Stack>
    </FormDialog>
  );
}
