"use client";
// 運営：配るもの の「フック」のタブ（K-2011）。見た目だけ（値は props・口は呼ばない）
//   フック＝仕組みで止める物。かけるのは運営だけ（決める人 2026-12-27：言葉で書いたルールは守られる保証が無い。
//   やり方・決まりの文はワークスペースがナレッジに書き、確実に止める物は運営がフックをかける）。
//   前の「ルール」のタブを作り替えた物（タブの数は増やさない）。表はほかのタブと同じ（features/V2/ops-list.tsx の OpsList）。
//   「フックを足す」は小窓（Dialog）：フックの名前 → かける先 → 何をするか → 止まった時にユーザーに出す文。
//   行の名前か「中身」を押すと、本体のチケットの詳細と同じ形で 1 件が開き、そこで直す（hook-detail.tsx・器は item-detail.tsx）。
//   効かせる順はスキルと同じ（決める人 2026-12-27）：足す・直す → 下書き → 版をかける。足した時・直した時にすぐ効く道は無い。
//   行の「止める」「効かせる」は、版とは別の効き目の入り切り（かけた版はそのまま・その場で状態が替わる。入れ物 host.tsx が行を持つ）。下書きの行には出さない
//   一覧は、状態・かける先・何をするか の札と、ワークスペース・スキルの選ぶ欄と、文字で探す欄で絞れる（絞る決まりは hook-filter.ts・表は hook-panel.tsx）
import { Ban, Eye, Play } from "lucide-react";
import { Button, Radio, RadioGroup, Select, TextArea, TextField, type BadgeTone } from "@/components/k";
import { type RespColumn } from "@/features/F12/shared/resp-table";
import { RowTitle } from "@/features/V2/list-table";
import { Inline, Note, Stack, ToneBadge } from "@/features/V2/parts";
import { FormDialog } from "./form-dialog";
import { type FilterGroup } from "./filter-list";
import { FILTER_ALL, SCOPE_EVERY, type HookFilter, type HookReach } from "./hook-filter";

/** 何をするか：block＝実行させない／approve＝実行の前に人の承認が要る／quiet＝決まった時間は外に出さない */
export type HookAction = "block" | "approve" | "quiet";
/** かける先：skill＝スキルごと／workspace＝ワークスペースごと／all＝全部 */
export type HookScope = "skill" | "workspace" | "all";
/** 効いている・止めた（運営がフックを止めた。行は残る）・下書き（足しただけで、まだ版をかけていない。どこにも効いていない） */
export type HookState = "on" | "off" | "draft";

export interface CatalogHook {
  id: string;
  name: string;
  action: HookAction;
  scope: HookScope;
  /** かける先の名前（スキルの名前・ワークスペースの名前）。全部なら持たない */
  target?: string;
  state: HookState;
  /** かかっているワークスペースの数 */
  using: number;
  /** 止まった時にユーザーに出す文（チケットの右の詳細に出る） */
  message: string;
  /** いまの版（「v2 ・ 12/10」） */
  version: string;
  /** その場で直した次の版の下書き（「v3」）。まだかけていない間だけ持つ */
  pending?: string;
  /** 止める訳（なぜこのフックをかけるか） */
  why: string;
  /** 条件（どんな時に効くか） */
  cond: string;
  /** 版の履歴（新しい順。k＝「v2 ・ 12/10」・v＝何を変えたか） */
  history: readonly { k: string; v: string }[];
}

/** 「フックを足す」の小窓の中身 */
export interface HookDraft {
  /** フックの名前（表の 1 列目に出る） */
  name: string;
  scope: HookScope;
  /** かける先に選んであるスキル・ワークスペース（全部なら空） */
  target: string;
  skills: readonly { value: string; label: string }[];
  workspaces: readonly { value: string; label: string }[];
  action: HookAction;
  /** 外に出さない時間（何をするかが quiet の時に出す欄） */
  hours: string;
  message: string;
}

/** 小窓の欄ごとの誤り（欄の下に出す字） */
export type HookDraftErrors = Partial<Record<"name" | "target" | "hours" | "message", string>>;

export interface HookActs {
  onHookOpen?: (id: string) => void;
  onHookToggle?: (id: string, on: boolean) => void;
}

export const HOOK_ACTION: Record<HookAction, { label: string; tone: BadgeTone; hint: string }> = {
  block: { label: "実行させない", tone: "danger", hint: "かける先では、このスキルを実行できません" },
  approve: {
    label: "実行の前に人の承認が要る",
    tone: "warning",
    hint: "実行の前に承認待ちに並び、人が承認するまで進みません",
  },
  quiet: {
    label: "決まった時間は外に出さない",
    tone: "neutral",
    hint: "決めた時間の間は外に出さず、時間が明けたら続きを実行します",
  },
};
const ACTION = HOOK_ACTION;
export const ACTION_ORDER: readonly HookAction[] = ["block", "approve", "quiet"];

export const HOOK_SCOPE: Record<HookScope, { label: string; hint: string }> = {
  skill: { label: "スキルごと", hint: "選んだスキルを使う、全部のワークスペースに効きます" },
  workspace: { label: "ワークスペースごと", hint: "選んだワークスペースだけに効きます" },
  all: { label: "全部", hint: "全部のワークスペースの、全部の人のAIに効きます" },
};
const SCOPE = HOOK_SCOPE;
export const SCOPE_ORDER: readonly HookScope[] = ["skill", "workspace", "all"];

/** フックの状態の札。チケットの状態ではないので、色は選ぶマスタを持たず決まった色で出す */
export const HOOK_STATE: Record<HookState, { label: string; tone: BadgeTone }> = {
  on: { label: "効いている", tone: "success" },
  off: { label: "止めた", tone: "neutral" },
  draft: { label: "下書き", tone: "neutral" },
};
/** 状態の札・選ぶ欄に並べる順 */
export const HOOK_STATE_ORDER: readonly HookState[] = ["on", "off", "draft"];

const STATE = HOOK_STATE;

/** かける先の字（「スキルごと：メールを送る」「全部」） */
export const scopeText = (r: CatalogHook): string =>
  r.target ? `${SCOPE[r.scope].label}：${r.target}` : SCOPE[r.scope].label;

/** 探す欄で当てる字 */
export const hookText = (r: CatalogHook): string =>
  `${r.name} ${ACTION[r.action].label} ${scopeText(r)} ${STATE[r.state].label} ${r.message}`;

/** ワークスペースを選んだ時の、その会社へのかかり方の印（全部にかかる物か・この会社だけの物かが分かる） */
const REACH: Record<HookReach, { label: string; tone: BadgeTone }> = {
  all: { label: "全部にかかる", tone: "neutral" },
  skill: { label: "スキルごとにかかる", tone: "neutral" },
  own: { label: "この会社だけ", tone: "progress" },
};

/** 絞り込みの札の組（状態・かける先・何をするか）。count＝その札に替えた時に残る行の数（ほかの条件は今のまま） */
export function hookFilterGroups(f: HookFilter, count: (part: Partial<HookFilter>) => number): FilterGroup[] {
  return [
    {
      key: "state",
      label: "状態",
      value: f.state,
      all: count({ state: FILTER_ALL }),
      options: HOOK_STATE_ORDER.map((s) => ({ value: s, label: STATE[s].label, count: count({ state: s }) })),
    },
    {
      key: "scope",
      label: "かける先",
      value: f.scope,
      all: count({ scope: FILTER_ALL }),
      options: [
        { value: SCOPE_EVERY, label: SCOPE.all.label, count: count({ scope: SCOPE_EVERY }) },
        { value: "workspace", label: SCOPE.workspace.label, count: count({ scope: "workspace" }) },
        { value: "skill", label: SCOPE.skill.label, count: count({ scope: "skill" }) },
      ],
    },
    {
      key: "action",
      label: "何をするか",
      value: f.action,
      all: count({ action: FILTER_ALL }),
      options: ACTION_ORDER.map((a) => ({ value: a, label: ACTION[a].label, count: count({ action: a }) })),
    },
  ];
}

/** reachOf＝ワークスペースを選んでいる時だけ渡す（その会社へのかかり方の列を足す） */
export function hookColumns(
  acts: HookActs,
  reachOf?: ((r: CatalogHook) => HookReach | null) | undefined,
): RespColumn<CatalogHook>[] {
  const reach: RespColumn<CatalogHook>[] = reachOf
    ? [
        {
          key: "reach",
          header: "この会社へのかかり方",
          nowrap: true,
          cell: (r) => {
            const how = reachOf(r);
            return how ? <ToneBadge of={REACH[how]} /> : "—";
          },
        },
      ]
    : [];
  return [
    {
      key: "name",
      header: "フック",
      card: "title",
      cell: (r) => <RowTitle onPick={() => acts.onHookOpen?.(r.id)}>{r.name}</RowTitle>,
    },
    { key: "action", header: "何をするか", nowrap: true, cell: (r) => <ToneBadge of={ACTION[r.action]} /> },
    { key: "scope", header: "かける先", cell: (r) => scopeText(r) },
    ...reach,
    { key: "state", header: "状態", nowrap: true, cell: (r) => <ToneBadge of={STATE[r.state]} /> },
    { key: "using", header: "かかっているワークスペース", num: true, cell: (r) => r.using },
    {
      key: "act",
      header: "操作",
      card: "action",
      cell: (r) => (
        <Inline>
          <Button
            size="sm"
            variant="outlined"
            icon={<Eye size={14} />}
            aria-label={`${r.name} の中身を見る`}
            onClick={() => acts.onHookOpen?.(r.id)}
          >
            中身
          </Button>
          {r.state === "draft" ? null : r.state === "on" ? (
            <Button
              size="sm"
              variant="outlined"
              icon={<Ban size={14} />}
              aria-label={`${r.name} を止める`}
              onClick={() => acts.onHookToggle?.(r.id, false)}
            >
              止める
            </Button>
          ) : (
            <Button
              size="sm"
              variant="outlined"
              icon={<Play size={14} />}
              aria-label={`${r.name} をもう一度効かせる`}
              onClick={() => acts.onHookToggle?.(r.id, true)}
            >
              効かせる
            </Button>
          )}
        </Inline>
      ),
    },
  ];
}

/** 「フックを足す」の小窓：フックの名前 → かける先（スキル／ワークスペース／全部）→ 何をするか（3 つから選ぶ）→ 止まった時にユーザーに出す文。
 *  値は入れ物が持つ（選び直すと、かける先の欄・時間の欄がその場で替わる）。誤りは欄の下 */
export function HookDialog({
  draft,
  errors,
  onChange,
  onClose,
  onSave,
}: {
  draft: HookDraft;
  errors?: HookDraftErrors | undefined;
  onChange?: ((next: HookDraft) => void) | undefined;
  onClose: (() => void) | undefined;
  onSave: (() => void) | undefined;
}) {
  const set = (part: Partial<HookDraft>): void => onChange?.({ ...draft, ...part });
  return (
    <FormDialog
      wide
      title="フックを足す"
      subtitle="仕組みで止めます。足した物は下書きになり、中身を確かめて版をかけた時から、かける先の全部の人のAIに効きます"
      saveLabel="下書きを作る"
      onSave={onSave}
      onClose={onClose}
    >
      <Stack>
        <TextField
          label="フックの名前"
          name="hook-name"
          required
          value={draft.name}
          error={errors?.name}
          onChange={(e) => set({ name: e.target.value })}
        />
        <RadioGroup
          legend="かける先"
          name="hook-scope"
          value={draft.scope}
          onValueChange={(v) => set({ scope: SCOPE_ORDER.find((s) => s === v) ?? "all", target: "" })}
        >
          {SCOPE_ORDER.map((s) => (
            <Radio key={s} value={s} description={SCOPE[s].hint}>
              {SCOPE[s].label}
            </Radio>
          ))}
        </RadioGroup>
        {draft.scope === "skill" ? (
          <Select
            label="かけるスキル"
            name="hook-skill"
            required
            options={[...draft.skills]}
            value={draft.target === "" ? null : draft.target}
            error={errors?.target}
            onValueChange={(v) => set({ target: v ?? "" })}
          />
        ) : null}
        {draft.scope === "workspace" ? (
          <Select
            label="かけるワークスペース"
            name="hook-workspace"
            required
            options={[...draft.workspaces]}
            value={draft.target === "" ? null : draft.target}
            error={errors?.target}
            onValueChange={(v) => set({ target: v ?? "" })}
          />
        ) : null}
        <RadioGroup
          legend="何をするか"
          name="hook-action"
          value={draft.action}
          onValueChange={(v) => set({ action: ACTION_ORDER.find((a) => a === v) ?? "block" })}
        >
          {ACTION_ORDER.map((a) => (
            <Radio key={a} value={a} description={ACTION[a].hint}>
              {ACTION[a].label}
            </Radio>
          ))}
        </RadioGroup>
        {draft.action === "quiet" ? (
          <TextField
            label="外に出さない時間"
            name="hook-hours"
            required
            value={draft.hours}
            error={errors?.hours}
            onChange={(e) => set({ hours: e.target.value })}
          />
        ) : null}
        <TextArea
          label="止まった時にユーザーに出す文"
          name="hook-message"
          required
          value={draft.message}
          error={errors?.message}
          onChange={(e) => set({ message: e.target.value })}
        />
        <Note>
          この文は、止まったチケットの右の詳細に「運営の決まりで止まっています」の知らせとして出ます。ワークスペースの人は、フックを外せません。
        </Note>
      </Stack>
    </FormDialog>
  );
}
