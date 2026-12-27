"use client";
// 運営：配るもの の「プランの定義」のタブ（K-2011）。見た目だけ（値は props・口は呼ばない）
//   プランの並びは、支払いの画面と同じ 1 つの見本（features/V2/plans-sample.ts）から来る。
//   おすすめ（決める人 2026-12-27）：運営がおすすめにできるプランは 1 つだけ。行に札「おすすめ」、行の操作に「おすすめにする」。
//   選ぶ前に確かめの小窓を挟む（全部のワークスペースの支払いの画面に効くため）。選ぶと前のおすすめは外れる
//   プランを足す・直す（決める人 2026-12-27）：頭の「プランを足す」と行の「直す」は小窓（PlanDialog）。足す＝名前・月の値段・上限・配るもの／直す＝名前と月の値段
import { Star } from "lucide-react";
import { Badge, Button, Confirm, Select, TextField } from "@/components/k";
import { type RespColumn } from "@/features/F12/shared/resp-table";
import { Inline, Note, Stack } from "@/features/V2/parts";
import { type PlanDef } from "@/features/V2/plans-sample";
import { type PlanKey } from "./abilities";
import { FormDialog } from "./form-dialog";
import { type PlanDraft, type PlanDraftErrors } from "./plan-form";
import { EditButton } from "./row-acts";

/** プランの 1 行。形は見本（features/V2/plans-sample.ts の PlanDef）と同じ 1 つ：鍵・名前・値段・上限・配るもの・おすすめの印（真は 1 行だけ） */
export type CatalogPlan = PlanDef;

/** おすすめを key の 1 行だけに付け替えた並び（前のおすすめは外れる） */
export function withRecommended(plans: readonly CatalogPlan[], key: PlanKey | null): CatalogPlan[] {
  return plans.map((p) => ({ ...p, recommended: p.key === key }));
}

export interface PlanActs {
  /** 行の「おすすめにする」を押したとき（確かめの小窓を開く） */
  onRecommend?: ((key: PlanKey) => void) | undefined;
  /** 行の「直す」を押したとき（名前と月の値段を直す小窓を開く） */
  onPlanEdit?: ((key: PlanKey) => void) | undefined;
}

/** プランの定義の表の列 */
export function planColumns(acts: PlanActs): RespColumn<CatalogPlan>[] {
  return [
    {
      key: "plan",
      header: "プラン",
      card: "title",
      nowrap: true,
      cell: (r) => (
        <Inline>
          {r.name}
          {r.recommended ? <Badge tone="success">おすすめ</Badge> : null}
        </Inline>
      ),
    },
    { key: "price", header: "月の値段（税別）", num: true, cell: (r) => r.price },
    { key: "places", header: "ワークスペース", num: true, cell: (r) => r.places },
    { key: "people", header: "人数", nowrap: true, cell: (r) => r.people },
    { key: "abilities", header: "スキル", nowrap: true, cell: (r) => r.abilities },
    { key: "duties", header: "くり返すチケット", nowrap: true, cell: (r) => r.duties },
    { key: "runs", header: "自分で動く回数（1 日）", nowrap: true, cell: (r) => r.runs },
    { key: "gives", header: "配るもの", cell: (r) => r.gives },
    {
      key: "act",
      header: "操作",
      card: "action",
      cell: (r) => (
        <Inline>
          <EditButton label={`${r.name} の名前と値段を直す`} onClick={() => acts.onPlanEdit?.(r.key)} />
          {r.recommended ? (
            <Note>いまのおすすめ</Note>
          ) : (
            <Button
              size="sm"
              variant="outlined"
              icon={<Star size={14} />}
              aria-label={`${r.name} をおすすめにする`}
              onClick={() => acts.onRecommend?.(r.key)}
            >
              おすすめにする
            </Button>
          )}
        </Inline>
      ),
    },
  ];
}

/** 「おすすめにする」の確かめの小窓。ask＝おすすめにしようとしているプランの鍵（開いていなければ null） */
export function RecommendConfirm({
  plans,
  ask,
  onConfirm,
  onClose,
}: {
  plans: readonly CatalogPlan[];
  ask: PlanKey | null;
  onConfirm: (() => void) | undefined;
  onClose: (() => void) | undefined;
}) {
  const next = ask ? plans.find((p) => p.key === ask) : undefined;
  if (!next) return null;
  const now = plans.find((p) => p.recommended);
  return (
    <Confirm
      open
      tone="primary"
      title={`${next.name} をおすすめにしますか`}
      description={
        now
          ? `おすすめにできるプランは 1 つだけです。いまのおすすめ（${now.name}）は外れます。`
          : "おすすめにできるプランは 1 つだけです。いまは、おすすめにしているプランがありません。"
      }
      caution={[
        "支払い方法を登録する画面のプランの並びで、このプランに札「おすすめ」が付き、最初から選ばれます。",
        "いま契約しているワークスペースのプランと値段は変わりません。",
      ]}
      confirmLabel="おすすめにする"
      onOpenChange={(o) => {
        if (!o) onClose?.();
      }}
      onConfirm={onConfirm ?? (() => undefined)}
    />
  );
}

/** 「プランを足す」「直す」の小窓。足す＝名前・月の値段・上限（人数・くり返すチケット・自分で動く回数）・配るもの（元にするプランと同じ）／直す＝名前と月の値段。
 *  値は入れ物が持つ。誤りは欄の下。決めると、表と「支払い方法を登録する」画面のプランの並びがそのまま替わる */
export function PlanDialog({
  draft,
  errors,
  plans,
  onChange,
  onSave,
  onClose,
}: {
  draft: PlanDraft;
  errors?: PlanDraftErrors | undefined;
  plans: readonly CatalogPlan[];
  onChange?: ((next: PlanDraft) => void) | undefined;
  onSave: (() => void) | undefined;
  onClose: (() => void) | undefined;
}) {
  const adding = draft.key === null;
  const bind = (field: "name" | "price" | "people" | "duties" | "runs") => ({
    name: `plan-${field}`,
    value: draft[field],
    error: errors?.[field],
    onChange: (e: { target: { value: string } }) => onChange?.({ ...draft, [field]: e.target.value }),
  });
  return (
    <FormDialog
      title={adding ? "プランを足す" : "プランを直す"}
      subtitle={
        adding
          ? "足したプランは、支払い方法を登録する画面のプランの並びに出ます"
          : "直した名前と値段は、支払い方法を登録する画面にそのまま出ます"
      }
      saveLabel={adding ? "プランを足す" : "直したプランを保存する"}
      onSave={onSave}
      onClose={onClose}
    >
      <Stack>
        <TextField label="プランの名前" required {...bind("name")} />
        <TextField label="月の値段" hint="税別・円" required inputMode="numeric" {...bind("price")} />
        {adding ? (
          <>
            <TextField label="人数の上限" hint="人" required inputMode="numeric" {...bind("people")} />
            <TextField label="くり返すチケットの上限" hint="空なら上限なし" inputMode="numeric" {...bind("duties")} />
            <TextField label="自分で動く回数の上限" hint="1 日・回" required inputMode="numeric" {...bind("runs")} />
            <Select
              label="配るもの"
              name="plan-base"
              required
              description="選んだプランと同じスキル・テンプレ・目標スキルを配ります"
              options={plans.map((p) => ({ value: p.key, label: `${p.name} と同じ` }))}
              value={draft.base === "" ? null : draft.base}
              onValueChange={(v) => onChange?.({ ...draft, base: v ?? "" })}
            />
          </>
        ) : (
          <Note>上限と配るものは、ここでは変えません（いま契約しているワークスペースに効くため）。</Note>
        )}
      </Stack>
    </FormDialog>
  );
}
