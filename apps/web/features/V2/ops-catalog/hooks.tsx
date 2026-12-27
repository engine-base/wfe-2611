"use client";
// 運営：配るもの の「フック」のタブ（K-2011）。見た目だけ（値は props・口は呼ばない）
//   フック＝仕組みで止める物。かけるのは運営だけ（決める人 2026-12-27：言葉で書いたルールは守られる保証が無い。
//   やり方・決まりの文はワークスペースがナレッジに書き、確実に止める物は運営がフックをかける）。
//   前の「ルール」のタブを作り替えた物（タブの数は増やさない）。表はほかのタブと同じ（features/V2/ops-list.tsx の OpsList）。
//   「フックを足す」は小窓（Dialog）：かける先 → 何をするか → 止まった時にユーザーに出す文
import { Ban, Pencil, Play } from "lucide-react";
import { Button, Dialog, Radio, RadioGroup, Select, TextArea, TextField, type BadgeTone } from "@/components/k";
import { type RespColumn } from "@/features/F12/shared/resp-table";
import { type OpsFilter } from "@/features/V2/ops-list";
import { Inline, Note, Stack, ToneBadge } from "@/features/V2/parts";

/** 何をするか：block＝実行させない／approve＝実行の前に人の承認が要る／quiet＝決まった時間は外に出さない */
export type HookAction = "block" | "approve" | "quiet";
/** かける先：skill＝スキルごと／workspace＝ワークスペースごと／all＝全部 */
export type HookScope = "skill" | "workspace" | "all";
/** 効いている・止めた（運営がフックを止めた。行は残る） */
export type HookState = "on" | "off";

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
}

/** 「フックを足す」の小窓の中身 */
export interface HookDraft {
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

export interface HookActs {
  onHookEdit?: (id: string) => void;
  onHookToggle?: (id: string, on: boolean) => void;
}

const noop = () => undefined;

const ACTION: Record<HookAction, { label: string; tone: BadgeTone; hint: string }> = {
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
const ACTION_ORDER: readonly HookAction[] = ["block", "approve", "quiet"];

const SCOPE: Record<HookScope, { label: string; hint: string }> = {
  skill: { label: "スキルごと", hint: "選んだスキルを使う、全部のワークスペースに効きます" },
  workspace: { label: "ワークスペースごと", hint: "選んだワークスペースだけに効きます" },
  all: { label: "全部", hint: "全部のワークスペースの、全部の人のAIに効きます" },
};
const SCOPE_ORDER: readonly HookScope[] = ["skill", "workspace", "all"];

/** フックの状態の札。チケットの状態ではないので、色は選ぶマスタを持たず決まった色で出す */
const STATE: Record<HookState, { label: string; tone: BadgeTone }> = {
  on: { label: "効いている", tone: "success" },
  off: { label: "止めた", tone: "neutral" },
};

const scopeText = (r: CatalogHook): string =>
  r.target ? `${SCOPE[r.scope].label}：${r.target}` : SCOPE[r.scope].label;

/** 探す欄で当てる字 */
export const hookText = (r: CatalogHook): string =>
  `${r.name} ${ACTION[r.action].label} ${scopeText(r)} ${STATE[r.state].label} ${r.message}`;

/** 状態で絞る札（効いている・止めた） */
export const HOOK_FILTERS: readonly OpsFilter<CatalogHook>[] = (["on", "off"] as const).map((s) => ({
  key: s,
  label: STATE[s].label,
  test: (r: CatalogHook) => r.state === s,
}));

export function hookColumns(acts: HookActs): RespColumn<CatalogHook>[] {
  return [
    { key: "name", header: "フック", card: "title", cell: (r) => <b>{r.name}</b> },
    { key: "action", header: "何をするか", nowrap: true, cell: (r) => <ToneBadge of={ACTION[r.action]} /> },
    { key: "scope", header: "かける先", cell: (r) => scopeText(r) },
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
            icon={<Pencil size={14} />}
            aria-label={`${r.name} を直す`}
            onClick={() => acts.onHookEdit?.(r.id)}
          >
            直す
          </Button>
          {r.state === "on" ? (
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

/** 「フックを足す」の小窓：かける先（スキル／ワークスペース／全部）→ 何をするか（3 つから選ぶ）→ 止まった時にユーザーに出す文 */
export function HookDialog({
  draft,
  onClose,
  onSave,
}: {
  draft: HookDraft;
  onClose: (() => void) | undefined;
  onSave: (() => void) | undefined;
}) {
  return (
    <Dialog
      open
      size="connect"
      title="フックを足す"
      subtitle="仕組みで止めます。かけた時から、かける先の全部の人のAIに効きます"
      onOpenChange={(o) => {
        if (!o) onClose?.();
      }}
      actions={
        <>
          <Button variant="outlined" onClick={onClose ?? noop}>
            やめる
          </Button>
          <Button onClick={onSave ?? noop}>フックをかける</Button>
        </>
      }
    >
      <Stack>
        <RadioGroup legend="かける先" name="hook-scope" defaultValue={draft.scope}>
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
            defaultValue={draft.target}
          />
        ) : null}
        {draft.scope === "workspace" ? (
          <Select
            label="かけるワークスペース"
            name="hook-workspace"
            required
            options={[...draft.workspaces]}
            defaultValue={draft.target}
          />
        ) : null}
        <RadioGroup legend="何をするか" name="hook-action" defaultValue={draft.action}>
          {ACTION_ORDER.map((a) => (
            <Radio key={a} value={a} description={ACTION[a].hint}>
              {ACTION[a].label}
            </Radio>
          ))}
        </RadioGroup>
        {draft.action === "quiet" ? (
          <TextField label="外に出さない時間" name="hook-hours" required defaultValue={draft.hours} />
        ) : null}
        <TextArea label="止まった時にユーザーに出す文" name="hook-message" required defaultValue={draft.message} />
        <Note>
          この文は、止まったチケットの右の詳細に「運営の決まりで止まっています」の知らせとして出ます。ワークスペースの人は、フックを外せません。
        </Note>
      </Stack>
    </Dialog>
  );
}
