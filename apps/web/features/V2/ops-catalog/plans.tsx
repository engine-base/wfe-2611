"use client";
// 運営：配るもの の「プランの定義」のタブ（K-2011）。見た目だけ（値は props・口は呼ばない）
//   プランの並びは、支払いの画面と同じ 1 つの見本（features/V2/plans-sample.ts）から来る。
//   おすすめ（決める人 2026-12-27）：運営がおすすめにできるプランは 1 つだけ。行に札「おすすめ」、行の操作に「おすすめにする」。
//   選ぶ前に確かめの小窓を挟む（全部のワークスペースの支払いの画面に効くため）。選ぶと前のおすすめは外れる
import { Star } from "lucide-react";
import { Badge, Button, Confirm } from "@/components/k";
import { type RespColumn } from "@/features/F12/shared/resp-table";
import { Inline, Note } from "@/features/V2/parts";
import { type PlanKey } from "./abilities";

export interface CatalogPlan {
  key: PlanKey;
  /** 画面に出すプランの名前（「チーム」） */
  name: string;
  /** 「¥15,000」 */
  price: string;
  places: number;
  people: string;
  /** 配るスキルの数（「5 つ」） */
  abilities: string;
  duties: string;
  runs: string;
  gives: string;
  /** 運営がおすすめにしたプランか（真は 1 行だけ） */
  recommended: boolean;
}

/** おすすめを key の 1 行だけに付け替えた並び（前のおすすめは外れる） */
export function withRecommended(plans: readonly CatalogPlan[], key: PlanKey | null): CatalogPlan[] {
  return plans.map((p) => ({ ...p, recommended: p.key === key }));
}

/** プランの定義の表の列。onRecommend＝行の「おすすめにする」を押したとき（確かめの小窓を開く） */
export function planColumns(onRecommend: ((key: PlanKey) => void) | undefined): RespColumn<CatalogPlan>[] {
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
      cell: (r) =>
        r.recommended ? (
          <Note>いまのおすすめ</Note>
        ) : (
          <Button
            size="sm"
            variant="outlined"
            icon={<Star size={14} />}
            aria-label={`${r.name} をおすすめにする`}
            onClick={() => onRecommend?.(r.key)}
          >
            おすすめにする
          </Button>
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
