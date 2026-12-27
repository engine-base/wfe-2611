"use client";
// 運営：配るもの の、フックの 1 件の中身（K-2011）。見た目だけ（値と口は props）。器は item-detail.tsx（本体のチケットの詳細と同じ部品）で、ここはフックの中身をその形に直すだけ。
//   上の行：種類・状態の札・下書きの版の札・いまの版 → 題名（フックの名前）→ 項目の行（状態・かける先・何をするか・版）
//   → 本文（止める訳・条件・止まった時にユーザーに出す文）→ 右側（版の履歴・かかっている先）。
//   効かせる順はスキルと同じ（決める人 2026-12-27）：題名・かける先・何をするか・本文を直す → 次の版の下書き →「新しい版をかける」でかけた時から効く。
//   直しただけでは効かない（いまの版がかかったまま）。足したばかりの下書き（状態「下書き」）は、どこにも効いておらず「v1 をかける」で効く。
//   状態（効いている・止めた）は版とは別の、効き目の入り切り（一覧の「止める」「効かせる」と同じ・版は変わらない）。下書きの間は入り切りできない
import { Ban, CircleDot, Play, ShieldAlert, Target, Upload } from "lucide-react";
import { Badge, Button, KSelect } from "@/components/k";
import { PropRow } from "@/features/F4/doc/notion/notion-parts";
import { Facts, type TagData } from "@/features/V2/detail";
import { ACTION_ORDER, HOOK_ACTION, HOOK_SCOPE, HOOK_STATE, SCOPE_ORDER, scopeText } from "./hooks";
import type { CatalogHook, HookScope } from "./hooks";
import type { ItemView } from "./item-detail";
import { ItemDoc, VersionRow, plainOption, renameWith, type DocPart } from "./item-fields";
import type { HookPatch } from "./shape";

export interface HookViewActs {
  /** かける先に選べるスキルの名前・ワークスペースの名前 */
  skills: readonly string[];
  places: readonly string[];
  /** 題名に受けられない名前の時の文（受けられるなら null） */
  nameError: (name: string) => string | null;
  onEdit?: ((patch: HookPatch) => void) | undefined;
  onRelease?: (() => void) | undefined;
  /** 効かせる（true）・止める（false） */
  onToggle?: ((on: boolean) => void) | undefined;
}

/** 入り切りで選べる状態（下書きは選ぶ物ではない：版をかけると「効いている」になる） */
const STATE_OPTIONS = (["on", "off"] as const).map((k) => plainOption(k, HOOK_STATE[k].label));
const SCOPE_OPTIONS = SCOPE_ORDER.map((k) => plainOption(k, HOOK_SCOPE[k].label));
const ACTION_OPTIONS = ACTION_ORDER.map((k) => plainOption(k, HOOK_ACTION[k].label));

/** かける先を選び直した時：選べる先の 1 つ目を入れる（全部なら、先の名前は持たない） */
function scopePatch(scope: HookScope, o: HookViewActs): HookPatch {
  if (scope === "all") return { scope, target: "" };
  return { scope, target: (scope === "skill" ? o.skills : o.places)[0] ?? "" };
}

/** 本文の区切り：止める訳・条件・止まった時にユーザーに出す文（どれも 1 つの文） */
const partsOf = (row: CatalogHook): readonly DocPart[] => [
  { key: "why", label: "止める訳", lines: row.why ? [row.why] : [], single: true, placeholder: "なぜ止めるかを書く" },
  {
    key: "cond",
    label: "条件",
    lines: row.cond ? [row.cond] : [],
    single: true,
    placeholder: "どんな時に効くかを書く",
  },
  { key: "message", label: "止まった時にユーザーに出す文", lines: row.message ? [row.message] : [], single: true },
];

function Rows({ row, o }: { row: CatalogHook; o: HookViewActs }) {
  const names = row.scope === "skill" ? o.skills : o.places;
  // いまの先が選べる並びに無い時（名前を変えたスキル など）も、いまの値として出す
  const targets = row.target && !names.includes(row.target) ? [row.target, ...names] : names;
  return (
    <>
      <PropRow icon={CircleDot} name="状態" propKey="state">
        {row.state === "draft" ? (
          <Badge tone={HOOK_STATE.draft.tone}>{`${HOOK_STATE.draft.label}（まだ効いていない）`}</Badge>
        ) : (
          <KSelect
            label="状態"
            labelHidden
            name="hook-state"
            size="row"
            options={STATE_OPTIONS}
            value={row.state}
            onChange={(v) => (v && v !== row.state ? o.onToggle?.(v === "on") : undefined)}
          />
        )}
      </PropRow>
      <PropRow icon={Target} name="かける先" propKey="scope">
        <span className="k-v2oc-pair">
          <KSelect
            label="かける先"
            labelHidden
            name="hook-scope"
            size="row"
            options={SCOPE_OPTIONS}
            value={row.scope}
            onChange={(v) => {
              const scope = SCOPE_ORDER.find((s) => s === v);
              if (scope && scope !== row.scope) o.onEdit?.(scopePatch(scope, o));
            }}
          />
          {row.scope === "all" ? null : (
            <KSelect
              label={row.scope === "skill" ? "かけるスキル" : "かけるワークスペース"}
              labelHidden
              name="hook-target"
              size="row"
              searchable
              options={targets.map((n) => plainOption(n, n))}
              value={row.target ?? null}
              onChange={(v) => (v ? o.onEdit?.({ target: v }) : undefined)}
            />
          )}
        </span>
      </PropRow>
      <PropRow icon={ShieldAlert} name="何をするか" propKey="action">
        <KSelect
          label="何をするか"
          labelHidden
          name="hook-action"
          size="row"
          options={ACTION_OPTIONS}
          value={row.action}
          onChange={(v) => {
            const action = ACTION_ORDER.find((a) => a === v);
            if (action) o.onEdit?.({ action });
          }}
        />
      </PropRow>
      <VersionRow version={row.version} pending={row.pending} />
    </>
  );
}

/** 押す物：止める・効かせる と、版をかける */
function Acts({ row, o }: { row: CatalogHook; o: HookViewActs }) {
  return (
    <>
      {row.state === "draft" ? null : row.state === "on" ? (
        <Button variant="outlined" size="sm" icon={<Ban size={14} />} onClick={() => o.onToggle?.(false)}>
          止める
        </Button>
      ) : (
        <Button variant="outlined" size="sm" icon={<Play size={14} />} onClick={() => o.onToggle?.(true)}>
          効かせる
        </Button>
      )}
      <Button size="sm" icon={<Upload size={14} />} onClick={o.onRelease}>
        {row.state === "draft" ? "v1 をかける" : row.pending ? `${row.pending} をかける` : "新しい版をかける"}
      </Button>
    </>
  );
}

/** フックの行 → 1 件の中身の形 */
export function hookView(row: CatalogHook, o: HookViewActs): ItemView {
  const tags: readonly TagData[] = [
    HOOK_STATE[row.state],
    ...(row.pending ? [{ label: `${row.pending} の下書き`, tone: "neutral" as const }] : []),
  ];
  return {
    kind: "フック",
    title: row.name,
    tags,
    when: row.version,
    rows: <Rows row={row} o={o} />,
    doc: (
      <ItemDoc
        parts={partsOf(row)}
        onChange={(key, lines) => {
          const text = lines[0] ?? "";
          o.onEdit?.(key === "why" ? { why: text } : key === "cond" ? { cond: text } : { message: text });
        }}
      />
    ),
    side: [
      { key: "history", label: "版の履歴", body: <Facts items={row.history} /> },
      {
        key: "reach",
        label: "かかっている先",
        body: (
          <Facts
            items={[
              { k: "かける先", v: scopeText(row) },
              { k: "かかっているワークスペース", v: `${row.using} か所` },
              { k: "何をするか", v: HOOK_ACTION[row.action].hint },
            ]}
          />
        ),
      },
    ],
    acts: <Acts row={row} o={o} />,
    onTitle: renameWith(row.name, o.nameError, (name) => o.onEdit?.({ name })),
  };
}
