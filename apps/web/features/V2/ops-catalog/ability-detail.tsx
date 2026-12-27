"use client";
// 運営：配るもの の、スキルの 1 件の中身（K-2011）。見た目だけ（値と口は props）。器は item-detail.tsx（本体のチケットの詳細と同じ部品）で、ここはスキルの中身をその形に直すだけ。
//   上の行：種類・状態の札・下書きの版の札・いまの版 → 題名（スキルの名前）→ 項目の行（状態・版・配るプラン・外に出るか・要るログイン情報・タグ）
//   → （止まっている時だけ）止まった訳 → 本文（目的・手順・確認項目・完了の条件）→ 右側（版の履歴・配った先）。
//   題名・配るプラン・外に出るか・要るログイン情報・本文は、その場で直せる。直すと次の版の下書きになり、「新しい版を配る」で配る。「止める」も残す。
//   タグは場所だけ（タグのマスターは次の直しで作る。今は見本の字で、直せない）
import { Ban, CircleDot, GitBranch, KeyRound, Layers, Send, Tag, Upload, Wrench } from "lucide-react";
import { Badge, Button, Callout, KSelect } from "@/components/k";
import { PropRow } from "@/features/F4/doc/notion/notion-parts";
import { Facts, type TagData } from "@/features/V2/detail";
import { Inline } from "@/features/V2/parts";
import { ABILITY_OUT, ABILITY_STATE, LoginBadge, StateBadge, planLabel } from "./abilities";
import type { AbilityOut, CatalogAbility, PlanName } from "./abilities";
import type { ItemView } from "./item-detail";
import { EditText, ItemDoc, plainOption, type DocPart } from "./item-fields";
import type { AbilityPatch } from "./shape";

export interface AbilityViewActs {
  /** 配る先に選べるプラン（「プラン」の画面で決めた並びと名前） */
  plans: readonly PlanName[];
  /** 題名に受けられない名前の時の文（受けられるなら null） */
  nameError: (name: string) => string | null;
  onEdit?: ((patch: AbilityPatch) => void) | undefined;
  onRelease?: (() => void) | undefined;
  onStop?: (() => void) | undefined;
}

const OUT_OPTIONS = (["inside", "approval"] as const).map((k) => plainOption(k, ABILITY_OUT[k].label));
const outOf = (v: string | null): AbilityOut => (v === "approval" ? "approval" : "inside");

/** 本文の区切り：目的・手順・確認項目・完了の条件 */
const partsOf = (row: CatalogAbility): readonly DocPart[] => [
  { key: "what", label: "目的", lines: row.body.what ? [row.body.what] : [], single: true },
  { key: "steps", label: "手順", lines: row.body.steps, numbered: true },
  { key: "checks", label: "確認項目", lines: row.body.checks },
  { key: "done", label: "完了の条件", lines: row.body.done ? [row.body.done] : [], single: true },
];

/** 本文の行を直した時の、直した所 */
function bodyPatch(key: string, lines: string[]): AbilityPatch {
  if (key === "what") return { body: { what: lines[0] ?? "" } };
  if (key === "done") return { body: { done: lines[0] ?? "" } };
  return { body: key === "steps" ? { steps: lines } : { checks: lines } };
}

function Rows({ row, o }: { row: CatalogAbility; o: AbilityViewActs }) {
  return (
    <>
      <PropRow icon={CircleDot} name="状態" propKey="state">
        <StateBadge of={row.state} />
      </PropRow>
      <PropRow icon={GitBranch} name="版" propKey="version">
        <Inline>
          {row.version}
          {row.pending ? <Badge tone="neutral">{`${row.pending} の下書き`}</Badge> : null}
        </Inline>
      </PropRow>
      <PropRow icon={Layers} name="配るプラン" propKey="plans">
        <KSelect
          multiple
          label="配るプラン"
          labelHidden
          name="ability-plans"
          size="row"
          options={o.plans.map((d) => plainOption(d.key, d.name))}
          value={row.plans}
          onChange={(v) => o.onEdit?.({ plans: o.plans.map((d) => d.key).filter((k) => v.includes(k)) })}
        />
      </PropRow>
      <PropRow icon={Send} name="外に出るか" propKey="out">
        <KSelect
          label="外に出るか"
          labelHidden
          name="ability-out"
          size="row"
          options={OUT_OPTIONS}
          value={row.out}
          onChange={(v) => o.onEdit?.({ out: outOf(v) })}
        />
      </PropRow>
      <PropRow icon={KeyRound} name="要るログイン情報" propKey="login">
        <Inline>
          <EditText
            label="要るログイン情報"
            value={row.login ?? ""}
            placeholder="なし（押して書く）"
            onChange={(login) => o.onEdit?.({ login })}
          />
          {row.login ? <LoginBadge /> : null}
        </Inline>
      </PropRow>
      <PropRow icon={Tag} name="タグ" propKey="tags">
        <Inline>
          {(row.tags ?? []).map((t) => (
            <Badge key={t}>{t}</Badge>
          ))}
          {row.tags && row.tags.length > 0 ? null : "—"}
        </Inline>
      </PropRow>
    </>
  );
}

/** 押す物：止める（配っている・止まっている時）と、版を配る（止まっている時は「直して版を出す」） */
function Acts({ row, o }: { row: CatalogAbility; o: AbilityViewActs }) {
  return (
    <>
      {row.state === "live" || row.state === "broken" ? (
        <Button variant="outlined" size="sm" icon={<Ban size={14} />} onClick={o.onStop}>
          止める
        </Button>
      ) : null}
      {row.state === "broken" ? (
        <Button size="sm" icon={<Wrench size={14} />} onClick={o.onRelease}>
          直して版を出す
        </Button>
      ) : (
        <Button size="sm" icon={<Upload size={14} />} onClick={o.onRelease}>
          {row.state === "draft" ? "版を出して配る" : row.pending ? `${row.pending} を配る` : "新しい版を配る"}
        </Button>
      )}
    </>
  );
}

/** スキルの行 → 1 件の中身の形 */
export function abilityView(row: CatalogAbility, o: AbilityViewActs): ItemView {
  const tags: readonly TagData[] = [
    ABILITY_STATE[row.state],
    ...(row.pending ? [{ label: `${row.pending} の下書き`, tone: "neutral" as const }] : []),
  ];
  // 配った先の「配るプラン」は、項目の行で直した今の値で出す（ほかの升は見本の値）
  const sent = row.body.sent.map((f) =>
    f.k === "配るプラン"
      ? {
          k: f.k,
          v: `${row.plans.map((k) => planLabel(o.plans, k)).join("・")}${row.state === "draft" ? "（配る予定）" : ""}`,
        }
      : f,
  );
  return {
    kind: "スキル",
    title: row.name,
    tags,
    when: row.version,
    rows: <Rows row={row} o={o} />,
    ...(row.body.broken
      ? {
          band: (
            <Callout tone="warn" title="このスキルは止まっています">
              <Facts items={row.body.broken} />
            </Callout>
          ),
        }
      : {}),
    doc: <ItemDoc parts={partsOf(row)} onChange={(key, lines) => o.onEdit?.(bodyPatch(key, lines))} />,
    side: [
      { key: "history", label: "版の履歴", body: <Facts items={row.body.history} /> },
      { key: "sent", label: "配った先", body: <Facts items={sent} /> },
    ],
    acts: <Acts row={row} o={o} />,
    onTitle: (name) => {
      const error = o.nameError(name);
      if (!error && name !== row.name) o.onEdit?.({ name });
      return error;
    },
  };
}
