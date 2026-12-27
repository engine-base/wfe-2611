"use client";
// 運営：配るもの の、スキルの 1 件の中身（K-2011）。見た目だけ（値と口は props）。器は item-detail.tsx（本体のチケットの詳細と同じ部品）で、ここはスキルの中身をその形に直すだけ。
//   上の行：種類・状態の札・下書きの版の札・いまの版 → 題名（スキルの名前）→ 項目の行（タグ・何を決めるか／すること・状態・版・配るプラン・使っているワークスペース・外に出るか・要るログイン情報）
//   → （止まっている時だけ）止まった訳 → 本文＝スキルのフォルダ（skill-folder.tsx：左に SKILL.md・references/・assets/・scripts/ の並び・右に開いたファイル。Claude のスキルの形）
//   → 右側（試した結果＝頼み方の例でスキルあり・なしを比べた物・版の履歴・配った先）。
//   作っている下書きも、この同じ形で開く（「自分のAI と話して作る」は、帯に頼む所が出る。「zip を上げる」は、読めたフォルダがそのまま並ぶ）。
//   題名・配るプラン・外に出るか・要るログイン情報・本文は、その場で直せる。直すと次の版の下書きになり、「新しい版を配る」で配る。「止める」も残す。
//   使えるテンプレ：運営が配るテンプレから選んで足す・外す（いくつでも：template-pick.tsx）。タグ・使えるテンプレ・配るプランは同じ部品（multi-pick.tsx：打って探す欄の付いた選ぶ窓＋札）。付け外しは次の版の下書きになる。テンプレの側は結果を出すだけ。
//   タグは、タグのマスター（tags.ts）から選ぶ（いくつでも・その場で新しいタグも足せる：tag-pick.tsx）。タグの付け外しでは版は変わらない。
//   タグ「目標」のスキルは、目標の立て方の型の中身が見える：項目の行に 工程、本文に 工程の並び・置く数・ふりかえりの観点。
//   版の履歴の札で、前の版と今の版を切り替えて見られる（前の版の中身を持つスキルだけ。前の版は読むだけ）
import { Ban, CircleDot, FileText, KeyRound, ListOrdered, NotebookPen } from "lucide-react";
import { Send, Tag, Upload, Users, Wrench } from "lucide-react";
import { Button, Callout, KSelect } from "@/components/k";
import { PropRow } from "@/features/F4/doc/notion/notion-parts";
import { Facts, type TagData } from "@/features/V2/detail";
import { Inline, Stack } from "@/features/V2/parts";
import { ABILITY_OUT, ABILITY_STATE, LoginBadge, StateBadge, planLabel } from "./abilities";
import type { AbilityBody, AbilityGoal, AbilityOut, CatalogAbility, PlanName } from "./abilities";
import type { ItemView } from "./item-detail";
import { EditText, PlansRow, VersionChips, VersionRow, plainOption, renameWith } from "./item-fields";
import type { DocPart } from "./item-fields";
import { versionNo, type AbilityPatch } from "./shape";
import { SkillFolderView, SkillTries, TalkAsk } from "./skill-folder-view";
import { TagPick } from "./tag-pick";
import { GOAL_TAG_ID, type CatalogTag } from "./tags";
import type { CatalogTemplate } from "./template";
import { TemplatePick } from "./template-pick";

/** 項目の行のうち、複数から選ぶ行（選ぶ窓を持つ行） */
export type AbilityPick = "tags" | "templates" | "plans";

export interface AbilityViewActs {
  /** 配る先に選べるプラン（「プラン」の画面で決めた並びと名前） */
  plans: readonly PlanName[];
  /** タグのマスター（並びの順） */
  tags: readonly CatalogTag[];
  /** 運営が配るテンプレ（「使えるテンプレ」の選ぶ欄の中身） */
  templates: readonly CatalogTemplate[];
  /** いま見ている版（版の履歴の k。無ければ今の版） */
  shown?: string | null | undefined;
  /** 見る版を切り替える（null＝今の版に戻る） */
  onVersion?: ((k: string | null) => void) | undefined;
  /** その場で足そうとしたタグの名前の誤り */
  tagError?: string | undefined;
  /** タグを付け外しした（版は変わらない） */
  onTags?: ((ids: string[]) => void) | undefined;
  /** その場で新しいタグを足して、このスキルに付ける */
  onTagNew?: ((name: string) => void) | undefined;
  /** 題名に受けられない名前の時の文（受けられるなら null） */
  nameError: (name: string) => string | null;
  onEdit?: ((patch: AbilityPatch) => void) | undefined;
  onRelease?: (() => void) | undefined;
  onStop?: (() => void) | undefined;
  /** 選ぶ窓を開いた形で描く項目の行（状態の入口だけが使う） */
  pick?: AbilityPick | undefined;
  /** 最初に開くフォルダのファイルの道（状態の入口だけが使う。無ければ SKILL.md） */
  file?: string | undefined;
  /** 「頼み方の例で試す」を押した */
  onTry?: (() => void) | undefined;
  /** 「下書きを書いてもらう」を押した（自分のAI と話して作る下書き） */
  onTalk?: (() => void) | undefined;
}

const OUT_OPTIONS = (["inside", "approval"] as const).map((k) => plainOption(k, ABILITY_OUT[k].label));
const outOf = (v: string | null): AbilityOut => (v === "approval" ? "approval" : "inside");

/** いまの版の鍵（見る版を切り替える札の、今の版） */
const NOW = "now";
const NO_GOAL: AbilityGoal = { stages: [], numbers: [], views: [] };
type ShownBody = Pick<AbilityBody, "what" | "steps" | "checks" | "done" | "goal">;

/** タグ「目標」が付いたスキルか（目標の立て方の型） */
const isGoal = (row: CatalogAbility): boolean => row.tags.includes(GOAL_TAG_ID);

/** 本文の区切り：目的 →（目標の立て方の型だけ）工程の並び・置く数・ふりかえりの観点 → 手順・確認項目・完了の条件 */
function partsOf(body: ShownBody, goal: boolean): readonly DocPart[] {
  const g = body.goal ?? NO_GOAL;
  return [
    { key: "what", label: "目的", lines: body.what ? [body.what] : [], single: true },
    ...(goal
      ? [
          { key: "stages", label: "工程の並び", lines: g.stages, numbered: true, placeholder: "工程を上から順に書く" },
          { key: "numbers", label: "置く数", lines: g.numbers, placeholder: "件数・単価 など、置く数を書く" },
          { key: "views", label: "ふりかえりの観点", lines: g.views, placeholder: "ふりかえりで見る事を書く" },
        ]
      : []),
    { key: "steps", label: "手順", lines: body.steps, numbered: true },
    { key: "checks", label: "確認項目", lines: body.checks },
    { key: "done", label: "完了の条件", lines: body.done ? [body.done] : [], single: true },
  ];
}

/** 本文の行を直した時の、直した所 */
function bodyPatch(row: CatalogAbility, key: string, lines: string[]): AbilityPatch {
  if (key === "what") return { body: { what: lines[0] ?? "" } };
  if (key === "done") return { body: { done: lines[0] ?? "" } };
  if (key === "steps") return { body: { steps: lines } };
  if (key === "checks") return { body: { checks: lines } };
  const g = row.body.goal ?? NO_GOAL;
  if (key === "stages") return { body: { goal: { ...g, stages: lines } } };
  return { body: { goal: key === "numbers" ? { ...g, numbers: lines } : { ...g, views: lines } } };
}

function Rows({ row, o, body }: { row: CatalogAbility; o: AbilityViewActs; body: ShownBody }) {
  const goal = isGoal(row);
  return (
    <>
      <PropRow icon={Tag} name="タグ" propKey="tags">
        <TagPick
          size="row"
          name="ability-tags"
          tags={o.tags}
          value={row.tags}
          error={o.tagError}
          open={o.pick === "tags"}
          onChange={o.onTags}
          onNew={o.onTagNew}
        />
      </PropRow>
      <PropRow icon={NotebookPen} name={goal ? "何を決めるか" : "すること"} propKey="summary">
        <EditText
          label={goal ? "何を決めるか" : "すること"}
          value={row.summary}
          onChange={(summary) => (summary ? o.onEdit?.({ summary }) : undefined)}
        />
      </PropRow>
      <PropRow icon={FileText} name="使えるテンプレ" propKey="templates">
        <TemplatePick
          size="row"
          name="ability-templates"
          templates={o.templates}
          value={row.templates}
          open={o.pick === "templates"}
          onChange={(templates) => o.onEdit?.({ templates })}
        />
      </PropRow>
      {goal ? (
        <PropRow icon={ListOrdered} name="工程" propKey="stages">
          {(body.goal ?? NO_GOAL).stages.join(" → ") || "—"}
        </PropRow>
      ) : null}
      <PropRow icon={CircleDot} name="状態" propKey="state">
        <StateBadge of={row.state} />
      </PropRow>
      <VersionRow version={row.version} pending={row.pending} />
      <PlansRow
        name="ability-plans"
        plans={o.plans}
        value={row.plans}
        open={o.pick === "plans"}
        onChange={(plans) => o.onEdit?.({ plans })}
      />
      <PropRow icon={Users} name="使っているワークスペース" propKey="using">
        {`${row.using} か所`}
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
    </>
  );
}

/** 版の履歴：前の版の中身を持つスキルは、札で見る版を切り替えられる */
function History({ row, o, on }: { row: CatalogAbility; o: AbilityViewActs; on: string }) {
  const olds = row.body.olds ?? [];
  if (olds.length === 0) return <Facts items={row.body.history} />;
  const now = row.pending ? `${row.pending}（下書き）` : `v${versionNo(row.version)}（いまの版）`;
  return (
    <Stack gap="sm">
      <VersionChips
        items={[{ key: NOW, label: now }, ...olds.map((x) => ({ key: x.k, label: `v${versionNo(x.k)}` }))]}
        on={on}
        onPick={(k) => o.onVersion?.(k === NOW ? null : k)}
      />
      <Facts items={row.body.history} />
    </Stack>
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
  // 前の版を見ている間は、その版の中身を読むだけで出す（直せるのは今の版だけ）
  const old = (row.body.olds ?? []).find((x) => x.k === o.shown);
  const body: ShownBody = old ? old.body : row.body;
  const talk = row.folder.talk;
  const band = old ? (
    <Callout title={`前の版（${old.k}）の中身を見ています`}>
      直せるのは今の版だけです。版の履歴の札で、今の版に戻ります。
    </Callout>
  ) : talk ? (
    <TalkAsk talk={talk} onAsk={(ask) => o.onEdit?.({ folder: { talk: { ask, done: false } } })} onDraft={o.onTalk} />
  ) : row.body.broken ? (
    <Callout tone="warn" title="このスキルは止まっています">
      <Facts items={row.body.broken} />
    </Callout>
  ) : null;
  return {
    kind: "スキル",
    title: row.name,
    tags,
    when: row.version,
    rows: <Rows row={row} o={o} body={body} />,
    ...(band ? { band } : {}),
    doc: (
      <SkillFolderView
        key={row.id}
        row={row}
        templates={o.templates}
        parts={partsOf(body, isGoal(row))}
        readOnly={old !== undefined}
        initial={o.file}
        onBody={(key, lines) => o.onEdit?.(bodyPatch(row, key, lines))}
        onEdit={o.onEdit}
      />
    ),
    side: [
      { key: "tries", label: "試した結果", body: <SkillTries folder={row.folder} onTry={o.onTry} /> },
      { key: "history", label: "版の履歴", body: <History row={row} o={o} on={old ? old.k : NOW} /> },
      { key: "sent", label: "配った先", body: <Facts items={sent} /> },
    ],
    acts: <Acts row={row} o={o} />,
    onTitle: renameWith(row.name, o.nameError, (name) => o.onEdit?.({ name })),
  };
}
