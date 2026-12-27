"use client";
// 運営：配るもの の「スキル」のタブ（K-2011）。見た目だけ（値は props・口は呼ばない）
//   スキル＝利用者が自分のAIでチケットに対して実行できる事（チケットを作る・メールを送る など）。運営が管理して配り、ワークスペースの人は自分のAIで使う。
//   表はほかのタブと同じ（features/V2/ops-list.tsx の OpsList）。行の「中身」は小窓（Dialog）に、台帳の 1 件と同じ区切り（DetailSection・Facts・Paper）で出す
import { Ban, Eye, Upload, Wrench } from "lucide-react";
import { Badge, Button, Dialog, type BadgeTone } from "@/components/k";
import { type RespColumn } from "@/features/F12/shared/resp-table";
import { DetailSection, Facts, Paper } from "@/features/V2/detail";
import { type OpsFilter } from "@/features/V2/ops-list";
import { Inline, Stack, Text } from "@/features/V2/parts";

/** プランの鍵（機械の鍵）。運営がプランを足せるので、決まった 3 つに絞らない（D-192.18） */
export type PlanKey = string;
/** プランの鍵と名前。並びと名前は「プランの定義」（props の plans）から受ける（画面に直接書かない） */
export interface PlanName {
  key: PlanKey;
  name: string;
}
/** 鍵からプランの名前（定義に無い鍵はそのまま出す） */
export function planLabel(defs: readonly PlanName[], key: PlanKey): string {
  return defs.find((d) => d.key === key)?.name ?? key;
}

/** 配っている・止まっている（配っているが動かない。運営が直して版を出す）・下書き（まだ配っていない）・止めた（運営が配るのを止めた） */
export type AbilityState = "live" | "broken" | "draft" | "stopped";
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
  /** 止まった訳（止まっている時だけ。k＝「いつから」など・v＝中身）。直すのは運営：直して版を出す */
  broken?: readonly { k: string; v: string }[];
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
  /** 使うのに要るログイン情報の名前（「Gmail」など。利用者が預けた物で自分のAIが操作する）。要らなければ持たない */
  login?: string;
  using: number;
  /** アップロードした新しい版の下書き（「v7」）。まだ配っていない間だけ持つ（いまの版は配ったまま） */
  pending?: string;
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
  broken: { label: "止まっている", tone: "warning" },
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

/** 使うのにログイン情報が要るスキルの札（利用者の側のスキルの画面 features/V2/skills と同じ言い方・同じ部品・同じ色） */
function LoginBadge() {
  return <Badge tone="warning">ログイン情報が要る</Badge>;
}

/** いまの版と状態の字（「v6 ・ 12/20 ・ 配っている」） */
export const abilityNow = (r: CatalogAbility): string => `${r.version} ・ ${STATE[r.state].label}`;
/** 次に出す版の字（「v7」） */
export const abilityNext = (r: CatalogAbility): string => `v${Number(/v(\d+)/.exec(r.version)?.[1] ?? "0") + 1}`;

/** 探す欄で当てる字 */
export const abilityText = (r: CatalogAbility): string =>
  `${r.name} ${r.summary} ${r.version} ${r.login ? `${r.login} ログイン情報が要る` : ""}`;

/** 状態で絞る札（配っている・止まっている・下書き・止めた） */
export const ABILITY_FILTERS: readonly OpsFilter<CatalogAbility>[] = (
  ["live", "broken", "draft", "stopped"] as const
).map((s) => ({ key: s, label: STATE[s].label, test: (r: CatalogAbility) => r.state === s }));

export function abilityColumns(acts: AbilityActs, defs: readonly PlanName[]): RespColumn<CatalogAbility>[] {
  return [
    // 列が多いので、名前は 1 行で（何をするかは「中身」の小窓で読む）。ログイン情報が要るスキルは、名前の横の札で分かる
    {
      key: "name",
      header: "スキル",
      card: "title",
      nowrap: true,
      cell: (r) => (
        <Inline>
          <b>{r.name}</b>
          {r.login ? <LoginBadge /> : null}
        </Inline>
      ),
    },
    {
      key: "version",
      header: "版",
      nowrap: true,
      cell: (r) =>
        r.pending ? (
          <Inline>
            {r.version}
            <Badge tone="neutral">{`${r.pending} の下書き`}</Badge>
          </Inline>
        ) : (
          r.version
        ),
    },
    { key: "state", header: "状態", nowrap: true, cell: (r) => <StateBadge of={r.state} /> },
    // 配るプランは「プランの定義」のタブで変える。ここは今の配り先を字で見せるだけ
    {
      key: "plans",
      header: "配るプラン",
      nowrap: true,
      cell: (r) => r.plans.map((k) => planLabel(defs, k)).join("・"),
    },
    { key: "out", header: "外に出る", nowrap: true, cell: (r) => <OutBadge of={r.out} /> },
    { key: "using", header: "使っているワークスペース", num: true, cell: (r) => r.using },
    {
      key: "act",
      header: "操作",
      card: "action",
      cell: (r) => (
        // 行の押す物は「中身」だけ（新しい版を配る・止めるは中身の小窓の下。列が多く、右の端が切れていた）
        <Button
          size="sm"
          variant="outlined"
          icon={<Eye size={14} />}
          aria-label={`${r.name} の中身を見る`}
          onClick={() => acts.onOpen?.(r.id)}
        >
          中身
        </Button>
      ),
    },
  ];
}

/** スキルの 1 行を開いた中身：（止まっている時だけ）止まった訳 → 何をするか → 手順の決まり → 版の履歴 → 配った先。
 *  押す物は下（新しい版を配る・止める）。止まっている時は「直して版を出す」（ユーザーの側に直す画面は無い：決める人 2026-12-27） */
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
      target={`${abilityNow(row)}${row.pending ? ` ・ ${row.pending} の下書きあり` : ""} ・ 外に出る：${OUT[row.out].label}`}
      onOpenChange={(o) => {
        if (!o) onClose?.();
      }}
      actions={
        <>
          <Button variant="outlined" onClick={onClose ?? noop}>
            閉じる
          </Button>
          {row.state === "live" || row.state === "broken" ? (
            <Button variant="outlined" icon={<Ban size={14} />} onClick={() => acts.onStop?.(row.id)}>
              止める
            </Button>
          ) : null}
          {row.state === "broken" ? (
            <Button icon={<Wrench size={14} />} onClick={() => acts.onRelease?.(row.id)}>
              直して版を出す
            </Button>
          ) : (
            <Button icon={<Upload size={14} />} onClick={() => acts.onRelease?.(row.id)}>
              {row.state === "draft" ? "版を出して配る" : row.pending ? `${row.pending} を配る` : "新しい版を配る"}
            </Button>
          )}
        </>
      }
    >
      <Stack>
        {row.body.broken ? (
          <DetailSection title="止まった訳">
            <Facts items={row.body.broken} />
          </DetailSection>
        ) : null}
        <DetailSection title="何をするか">
          <Text>{row.body.what}</Text>
          <Facts
            items={[
              { k: "外に出る", v: <OutBadge of={row.out} /> },
              {
                k: "要るログイン情報",
                v: row.login ? (
                  <Inline>
                    {`${row.login}（利用者が預けた物で、自分のAIが操作する）`}
                    <LoginBadge />
                  </Inline>
                ) : (
                  "なし"
                ),
              },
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
