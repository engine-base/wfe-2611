"use client";
// 運営：配るもの の「スキル」のタブ（K-2011）。見た目だけ（値は props・口は呼ばない）
//   スキル＝利用者が自分のAIでチケットに対して実行できる事（チケットを作る・メールを送る など）。運営が管理して配り、ワークスペースの人は自分のAIで使う。
//   表はほかのタブと同じ（filter-list.tsx。組み立ては ability-panel.tsx）。列にタグ。行の名前か「中身」を押すと、本体のチケットの詳細と同じ形で 1 件が開く（ability-detail.tsx・器は item-detail.tsx）
import { Eye } from "lucide-react";
import { Badge, Button, ColorFace, type BadgeTone } from "@/components/k";
import { type RespColumn } from "@/features/F12/shared/resp-table";
import { RowTitle } from "@/features/V2/list-table";
import { Inline } from "@/features/V2/parts";
import type { SkillFolder } from "./skill-folder";
import { tagLook, tagsOf, type CatalogTag } from "./tags";

/** プランの鍵（機械の鍵）。運営がプランを足せるので、決まった 3 つに絞らない（D-192.18） */
export type PlanKey = string;
/** プランの鍵と名前。並びと名前は「プラン」の画面で決めた物（props の plans）を受ける（画面に直接書かない） */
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

/** 目標の立て方の型の中身（タグ「目標」が付いたスキルだけが持つ） */
export interface AbilityGoal {
  /** 工程の並び（上から順。「引合」→「提案」→「受注」） */
  stages: readonly string[];
  /** 置く数（件数・単価 など。値は会社の人が決める） */
  numbers: readonly string[];
  /** ふりかえりの観点 */
  views: readonly string[];
}
/** 前の版の中身（版を切り替えて見る時に出す。直せない） */
export interface AbilityOld {
  /** 版の履歴の k と同じ字（「v2 ・ 11/26」） */
  k: string;
  body: Pick<AbilityBody, "what" | "steps" | "checks" | "done" | "goal">;
}

/** 行を開いた時の中身 */
export interface AbilityBody {
  /** 目的（何をするか） */
  what: string;
  /** 手順の決まり（上から順に） */
  steps: readonly string[];
  /** 確認項目（実行の後に確かめる事） */
  checks: readonly string[];
  /** 完了の条件 */
  done: string;
  /** 目標の立て方の型の中身（工程の並び・置く数・ふりかえりの観点）。タグ「目標」のスキルで見える */
  goal?: AbilityGoal;
  /** 前の版の中身（在る版だけ切り替えて見られる） */
  olds?: readonly AbilityOld[];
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
  /** 付いているタグの id（タグのマスター tags.ts。「目標」もその 1 つ） */
  tags: readonly string[];
  /** 使えるテンプレの id（運営が配るテンプレから選ぶ・いくつでも。テンプレの側の「使っているスキル」は、ここから作る） */
  templates: readonly string[];
  /** アップロードした・その場で直した新しい版の下書き（「v7」）。まだ配っていない間だけ持つ（いまの版は配ったまま） */
  pending?: string;
  /** スキルのフォルダの中身（SKILL.md の name・description、references/・scripts/ のファイル、頼み方の例で試した結果）。本文は body・assets/ は templates から作る */
  folder: SkillFolder;
  body: AbilityBody;
}

export interface AbilityActs {
  onRelease?: (id: string) => void;
  onStop?: (id: string) => void;
  onOpen?: (id: string) => void;
  onTogglePlan?: (id: string, plan: PlanKey, on: boolean) => void;
}

/** スキルの状態の札。チケットの状態ではないので、色は選ぶマスタを持たず決まった色で出す */
export const ABILITY_STATE: Record<AbilityState, { label: string; tone: BadgeTone }> = {
  live: { label: "配っている", tone: "success" },
  broken: { label: "止まっている", tone: "warning" },
  draft: { label: "下書き", tone: "neutral" },
  stopped: { label: "止めた", tone: "danger" },
};
const STATE = ABILITY_STATE;
export function StateBadge({ of }: { of: AbilityState }) {
  const s = STATE[of];
  return <Badge tone={s.tone}>{s.label}</Badge>;
}

export const ABILITY_OUT: Record<AbilityOut, { label: string; tone: BadgeTone }> = {
  inside: { label: "出ない", tone: "neutral" },
  approval: { label: "承認が要る", tone: "warning" },
};
function OutBadge({ of }: { of: AbilityOut }) {
  const o = ABILITY_OUT[of];
  return <Badge tone={o.tone}>{o.label}</Badge>;
}

/** 使うのにログイン情報が要るスキルの札（利用者の側のスキルの画面 features/V2/skills と同じ言い方・同じ部品・同じ色） */
export function LoginBadge() {
  return <Badge tone="warning">ログイン情報が要る</Badge>;
}

/** いまの版と状態の字（「v6 ・ 12/20 ・ 配っている」） */
export const abilityNow = (r: CatalogAbility): string => `${r.version} ・ ${STATE[r.state].label}`;
/** 次に出す版の字（「v7」） */
export const abilityNext = (r: CatalogAbility): string => `v${Number(/v(\d+)/.exec(r.version)?.[1] ?? "0") + 1}`;

/** 探す欄で当てる字（付いているタグの名前も当てる） */
export const abilityText = (r: CatalogAbility, tags: readonly CatalogTag[]): string =>
  `${r.name} ${r.summary} ${r.version} ${tagsOf(r.tags, tags)
    .map((t) => t.name)
    .join(" ")} ${r.login ? `${r.login} ログイン情報が要る` : ""}`;

export function abilityColumns(
  acts: AbilityActs,
  defs: readonly PlanName[],
  tags: readonly CatalogTag[],
): RespColumn<CatalogAbility>[] {
  return [
    // 列が多いので、名前は 1 行で（何をするかは、開いた中身で読む）。ログイン情報が要るスキルは、名前の横の札で分かる
    {
      key: "name",
      header: "スキル",
      card: "title",
      nowrap: true,
      cell: (r) => (
        <Inline>
          <RowTitle onPick={() => acts.onOpen?.(r.id)}>{r.name}</RowTitle>
          {r.login ? <LoginBadge /> : null}
        </Inline>
      ),
    },
    {
      key: "tags",
      header: "タグ",
      cell: (r) => (
        <Inline>
          {tagsOf(r.tags, tags).map((t) => (
            <ColorFace key={t.id} look={tagLook(t)} size="sm" />
          ))}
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
    // ここは今の配り先を字で見せるだけ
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
        // 行の押す物は「中身」だけ（新しい版を配る・止めるは開いた中身の中。列が多く、右の端が切れていた）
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
