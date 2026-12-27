"use client";
// 運営：配るもの の「作る」の小窓（K-2011）。見た目だけ（値と口は props だけ）。
//   頭のボタン「スキルを作る」が開く（テンプレは形式と中身を持つので別の小窓 template-form.tsx）。目標の立て方の型も、ここで作るスキルの 1 つ（タグ「目標」を付ける）。
//   タグは、タグのマスターから選ぶ（いくつでも・その場で新しいタグも足せる：tag-pick.tsx）。
//   作った物は下書きの行（版「v1（下書き）」）になり、開いた中身の「版を出して配る」で配る。誤りは欄の下
import { Radio, RadioGroup, TextArea, TextField } from "@/components/k";
import { Stack } from "@/features/V2/parts";
import { type AbilityOut, type PlanName } from "./abilities";
import { FormDialog } from "./form-dialog";
import { PlanChecks } from "./plan-checks";
import { TagPick } from "./tag-pick";
import { type CatalogTag } from "./tags";
import type { CatalogTemplate } from "./template";
import { TemplatePick } from "./template-pick";
import { type CreateDraft, type CreateErrors } from "./forms";

export interface CreateDialogProps {
  draft: CreateDraft;
  errors?: CreateErrors | undefined;
  /** 配るプランの印の並び（「プラン」の画面で決めたとおり） */
  plans: readonly PlanName[];
  /** タグのマスター（並びの順） */
  tags: readonly CatalogTag[];
  /** 運営が配るテンプレ（「使えるテンプレ」の選ぶ欄の中身） */
  templates: readonly CatalogTemplate[];
  /** その場で足そうとしたタグの名前の誤り */
  tagError?: string | undefined;
  /** その場で新しいタグを足して、このスキルに付ける */
  onTagNew?: ((name: string) => void) | undefined;
  onChange?: ((next: CreateDraft) => void) | undefined;
  onSave: (() => void) | undefined;
  onClose: (() => void) | undefined;
}

const OUT_ORDER: readonly AbilityOut[] = ["inside", "approval"];
const OUT_COPY: Record<AbilityOut, { label: string; hint: string }> = {
  inside: { label: "外に出ない", hint: "チケットを作る・台帳に入れる など。承認なしで実行できます" },
  approval: { label: "外に出る（承認が要る）", hint: "メールを送る・請求書を作る など。実行の前に人の承認を挟みます" },
};

/** 手順の決まり・外に出るか・要るログイン情報 */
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

export function CreateDialog(p: CreateDialogProps) {
  const d = p.draft;
  return (
    <FormDialog
      wide
      title="スキルを作る"
      subtitle="自分のAIがチケットに対して実行できる事を 1 つ作ります。作った物は下書きになり、版を出すと配られます"
      saveLabel="下書きを作る"
      onSave={p.onSave}
      onClose={p.onClose}
    >
      <Stack>
        <TextField
          label="スキルの名前"
          name="create-name"
          required
          value={d.name}
          error={p.errors?.name}
          onChange={(e) => p.onChange?.({ ...d, name: e.target.value })}
        />
        <TextField
          label="すること（1 行）"
          name="create-text"
          required
          value={d.text}
          error={p.errors?.text}
          onChange={(e) => p.onChange?.({ ...d, text: e.target.value })}
        />
        <TagPick
          size="field"
          name="create-tags"
          tags={p.tags}
          value={d.tags}
          error={p.tagError}
          onChange={(tags) => p.onChange?.({ ...d, tags })}
          onNew={p.onTagNew}
        />
        <TemplatePick
          size="field"
          name="create-templates"
          templates={p.templates}
          value={d.templates}
          onChange={(templates) => p.onChange?.({ ...d, templates })}
        />
        <AbilityFields p={p} />
        <PlanChecks
          name="create"
          plans={p.plans}
          value={d.plans}
          error={p.errors?.plans}
          onChange={(plans) => p.onChange?.({ ...d, plans })}
        />
      </Stack>
    </FormDialog>
  );
}
