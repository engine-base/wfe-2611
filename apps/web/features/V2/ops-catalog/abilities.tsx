"use client";
// 運営：配るもの の「スキル」のタブ（K-2011）。見た目だけ（値は props・口は呼ばない）
//   スキル＝利用者が自分のAIでチケットに対して実行できる事（チケットを作る・メールを送る など）。運営が管理して配り、ワークスペースの人は自分のAIで使う。
//   表はほかのタブと同じ（features/V2/ops-list.tsx の OpsList）。行の「中身」は小窓（Dialog）に、公開の審査と同じ区切り（DetailSection・Facts・Paper）で出す
import { Ban, Eye, Upload } from "lucide-react";
import { Badge, Button, Checkbox, Dialog, type BadgeTone } from "@/components/k";
import { type RespColumn } from "@/features/F12/shared/resp-table";
import { DetailSection, Facts, Paper } from "@/features/V2/detail";
import { type OpsFilter } from "@/features/V2/ops-list";
import { Inline, Stack, Text } from "@/features/V2/parts";

export type PlanKey = "free" | "team" | "business";
export const PLAN_ORDER: readonly PlanKey[] = ["free", "team", "business"];
export const PLAN_LABEL: Record<PlanKey, string> = { free: "無料", team: "チーム", business: "ビジネス" };

/** 配っている・下書き（まだ配っていない）・止めた */
export type AbilityState = "live" | "draft" | "stopped";
/** 外に出るか：出ない（承認なしで実行できる）・承認が要る（外に出る物は人の承認を挟む） */
export type AbilityOut = "inside" | "approval";

/** 行を開いた時の中身 */
export interface AbilityBody {
  /** 何をするか */
  what: string;
  /** 手順の決まり（上から順に） */
  steps: readonly string[];
  /** 版の履歴（新しい順。k＝「v6 ・ 12/20」・v＝何を変えたか） */
  history: readonly { k: string; v: string }[];
  /** 配った先（プラン・ワークスペースの数 など） */
  sent: readonly { k: string; v: string }[];
}
export interface CatalogAbility {
  id: string;
  name: string;
  /** 1 行の説明 */
  summary: string;
  /** 「v6 ・ 12/20」 */
  version: string;
  state: AbilityState;
  plans: readonly PlanKey[];
  out: AbilityOut;
  /** 使う外部サービス（無ければ「なし」） */
  services: string;
  using: number;
  body: AbilityBody;
}

export interface AbilityActs {
  onRelease?: (id: string) => void;
  onStop?: (id: string) => void;
  onOpen?: (id: string) => void;
  onTogglePlan?: (id: string, plan: PlanKey, on: boolean) => void;
}

const noop = () => undefined;

/** スキルの状態の札。チケットの状態ではないので、色は選ぶマスタを持たず決まった色で出す */
const STATE: Record<AbilityState, { label: string; tone: BadgeTone }> = {
  live: { label: "配っている", tone: "success" },
  draft: { label: "下書き", tone: "neutral" },
  stopped: { label: "止めた", tone: "danger" },
};
function StateBadge({ of }: { of: AbilityState }) {
  const s = STATE[of];
  return <Badge tone={s.tone}>{s.label}</Badge>;
}

const OUT: Record<AbilityOut, { label: string; tone: BadgeTone }> = {
  inside: { label: "出ない", tone: "neutral" },
  approval: { label: "承認が要る", tone: "warning" },
};
function OutBadge({ of }: { of: AbilityOut }) {
  const o = OUT[of];
  return <Badge tone={o.tone}>{o.label}</Badge>;
}

/** 状態で絞る札（配っている・下書き・止めた） */
export const ABILITY_FILTERS: readonly OpsFilter<CatalogAbility>[] = (["live", "draft", "stopped"] as const).map(
  (s) => ({ key: s, label: STATE[s].label, test: (r: CatalogAbility) => r.state === s }),
);

export function abilityColumns(acts: AbilityActs): RespColumn<CatalogAbility>[] {
  return [
    {
      key: "name",
      header: "スキル",
      card: "title",
      cell: (r) => (
        <span className="k-op-name">
          <b>{r.name}</b>
          <span>{r.summary}</span>
        </span>
      ),
    },
    { key: "version", header: "版", nowrap: true, cell: (r) => r.version },
    { key: "state", header: "状態", nowrap: true, cell: (r) => <StateBadge of={r.state} /> },
    {
      key: "plans",
      header: "配るプラン",
      cell: (r) => (
        <Inline>
          {PLAN_ORDER.map((k) => (
            <Checkbox
              key={k}
              size="sm"
              name={`plan-${r.id}`}
              value={k}
              checked={r.plans.includes(k)}
              onChange={(e) => acts.onTogglePlan?.(r.id, k, e.target.checked)}
            >
              {PLAN_LABEL[k]}
            </Checkbox>
          ))}
        </Inline>
      ),
    },
    { key: "out", header: "外に出る", nowrap: true, cell: (r) => <OutBadge of={r.out} /> },
    { key: "services", header: "使う外部サービス", cell: (r) => r.services },
    { key: "using", header: "使っているワークスペース", num: true, cell: (r) => r.using },
    {
      key: "act",
      header: "操作",
      card: "action",
      cell: (r) => (
        <Inline>
          <Button
            size="sm"
            variant="outlined"
            icon={<Upload size={14} />}
            aria-label={`${r.name} の新しい版を配る`}
            onClick={acts.onRelease ? () => acts.onRelease?.(r.id) : noop}
          >
            新しい版を配る
          </Button>
          {r.state === "live" ? (
            <Button
              size="sm"
              variant="ghost"
              icon={<Ban size={14} />}
              aria-label={`${r.name} を止める`}
              onClick={() => acts.onStop?.(r.id)}
            >
              止める
            </Button>
          ) : null}
          <Button
            size="sm"
            variant="ghost"
            icon={<Eye size={14} />}
            aria-label={`${r.name} の中身を見る`}
            onClick={() => acts.onOpen?.(r.id)}
          >
            中身
          </Button>
        </Inline>
      ),
    },
  ];
}

/** スキルの 1 行を開いた中身：何をするか → 手順の決まり → 版の履歴 → 配った先。押す物は下（新しい版を配る・止める） */
export function AbilityDialog({
  row,
  acts,
  onClose,
}: {
  row: CatalogAbility;
  acts: AbilityActs;
  onClose: (() => void) | undefined;
}) {
  return (
    <Dialog
      open
      title={row.name}
      target={`${row.version} ・ ${STATE[row.state].label} ・ 外に出る：${OUT[row.out].label}`}
      onOpenChange={(o) => {
        if (!o) onClose?.();
      }}
      actions={
        <>
          <Button variant="outlined" onClick={onClose ?? noop}>
            閉じる
          </Button>
          {row.state === "live" ? (
            <Button variant="outlined" icon={<Ban size={14} />} onClick={() => acts.onStop?.(row.id)}>
              止める
            </Button>
          ) : null}
          <Button icon={<Upload size={14} />} onClick={() => acts.onRelease?.(row.id)}>
            新しい版を配る
          </Button>
        </>
      }
    >
      <Stack>
        <DetailSection title="何をするか">
          <Text>{row.body.what}</Text>
          <Facts
            items={[
              { k: "外に出る", v: <OutBadge of={row.out} /> },
              { k: "使う外部サービス", v: row.services },
            ]}
          />
        </DetailSection>
        <DetailSection title="手順の決まり">
          <Paper>
            <Stack gap="sm">
              {row.body.steps.map((s, i) => (
                <Text key={s}>{`${i + 1}. ${s}`}</Text>
              ))}
            </Stack>
          </Paper>
        </DetailSection>
        <DetailSection title="版の履歴">
          <Facts items={row.body.history} />
        </DetailSection>
        <DetailSection title="配った先">
          <Facts items={row.body.sent} />
        </DetailSection>
      </Stack>
    </Dialog>
  );
}
