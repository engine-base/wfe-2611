"use client";
// 運営：配るもの /ops/catalog（K-2011・D-027・D-037・D-026・D-076.10・D-077.5）。見た目だけ（値は props・口は呼ばない）
//   運営が配る スキル・くり返すチケットのひな形・テンプレ・目標スキルを版で持ち、プランごとに出し分ける。プランの定義もここで見る。
//   フック＝仕組みで止める物（実行させない・実行の前に人の承認が要る・決まった時間は外に出さない）。かけるのは運営だけ。
//   前の「ルール」のタブを作り替えた（決める人 2026-12-27：言葉のルールは置かない。表と「フックを足す」の小窓は hooks.tsx）。
//   スキル＝利用者が自分のAIでチケットに対して実行できる事。運営が管理して配る（表と行の中身は abilities.tsx）。
//   版を出す前には確かめの小窓（Confirm）を挟む（全部のワークスペースに効くため）。
//   タブを開いた頭に、そのタブが何で・誰が何のために使うかを 1 行で出す（決める人 2026-12-27「そもそもこれ見えないんだけど」。重なって見える物は違いも書く）。
//   頭のボタンと行の操作は、押すと小窓が開き、決めると表の行が替わる（値と小窓は入れ物 host.tsx が持つ・ここは描くだけ）。
//   スキルは「スキルをアップロード」でも入れられる（upload.tsx）。プランは「プランを足す」・行の「直す」「おすすめにする」（plans.tsx）。
//   6 つの種類はどれも、今の運営の画面と同じ表（絞り込みの札・探す欄・幅で出し分ける表＝features/V2/ops-list.tsx の OpsList）。スキルも同じ表で出す
import { Plus, Upload } from "lucide-react";
import type { ReactNode } from "react";
import { Badge, Button, Callout, Confirm } from "@/components/k";
import { Empty, PageBody, PageHeader, Tabs } from "@/components/k";
import { TextLink } from "@/components/k";
import { type RespColumn } from "@/features/F12/shared/resp-table";
import { HeadActs } from "@/features/V2/head-acts";
import { ABILITY_FILTERS, AbilityDialog, abilityColumns, abilityNext, abilityNow, abilityText } from "./abilities";
import { type CatalogAbility, type PlanKey, type PlanName } from "./abilities";
import { HOOK_FILTERS, HookDialog, hookColumns, hookText } from "./hooks";
import { type CatalogHook, type HookActs, type HookDraft } from "./hooks";
import { CreateDialog } from "./create";
import { type CreateDraft, type CreateErrors } from "./forms";
import { type HookDraftErrors } from "./hooks";
import { type PlanDraft, type PlanDraftErrors } from "./plan-form";
import { PlanDialog, RecommendConfirm, planColumns, type CatalogPlan } from "./plans";
import { type UploadHow, type UploadState } from "./upload";
import { UploadDialog } from "./upload-dialog";
import { OpsList, type OpsFilter } from "@/features/V2/ops-list";
import { Inline, Note, Stack } from "@/features/V2/parts";
import { TabsScroll } from "@/features/V2/tabs-scroll";

export type { AbilityBody, AbilityOut, AbilityState, CatalogAbility, PlanKey, PlanName } from "./abilities";
export type { CatalogHook, HookAction, HookDraft, HookScope, HookState } from "./hooks";
export type { CatalogPlan } from "./plans";

/** abilities＝スキル（自分のAIがチケットに対して実行できる事）／hooks＝フック（仕組みで止める物）／skills＝目標スキル（目標の立て方の型） */
export type CatalogTab = "abilities" | "duties" | "hooks" | "templates" | "skills" | "plans";

export interface CatalogDuty {
  id: string;
  name: string;
  /** このくり返すチケットのひな形が使うスキルの名前 */
  ability: string;
  version: string;
  plans: readonly PlanKey[];
  using: number;
}
export interface CatalogTemplate {
  id: string;
  name: string;
  use: string;
  version: string;
  plans: readonly PlanKey[];
}
export interface CatalogSkill {
  id: string;
  name: string;
  industry: string;
  decides: string;
  version: string;
  plans: readonly PlanKey[];
  using: number;
}
/** 版を出す確かめに出す中身 */
export interface ReleaseDraft {
  name: string;
  from: string;
  to: string;
  /** 配る先（「全部のプラン」など） */
  to_plans: string;
  using: number;
  /** 外に出るスキルのときに足す注意の 1 行 */
  outward?: string;
}
/** 押して動く小窓の値と口（どれも入れ物 host.tsx が持つ。開いているときだけ中身を持つ） */
export interface CatalogDialogProps {
  /** フックの小窓の欄ごとの誤り */
  hookErrors?: HookDraftErrors;
  onHookNewChange?: (next: HookDraft) => void;
  /** 「作る」の小窓（スキル・くり返すチケットのひな形・テンプレ・目標スキル） */
  createDraft?: CreateDraft | null;
  createErrors?: CreateErrors;
  onCreateChange?: (next: CreateDraft) => void;
  onCreateSave?: () => void;
  onCreateClose?: () => void;
  /** 「スキルをアップロード」の小窓 */
  upload?: UploadState | null;
  onUpload?: () => void;
  onUploadPick?: (file: string) => void;
  onUploadHow?: (how: UploadHow) => void;
  onUploadRename?: (name: string) => void;
  onUploadSameSave?: () => void;
  onUploadClose?: () => void;
  /** 「止める」の確かめの小窓：止めようとしているスキルの id */
  stopAsk?: string | null;
  onStopConfirm?: () => void;
  onStopClose?: () => void;
  /** 「プランを足す」「直す」の小窓 */
  planDraft?: PlanDraft | null;
  planErrors?: PlanDraftErrors;
  onPlanEdit?: (plan: PlanKey) => void;
  onPlanChange?: (next: PlanDraft) => void;
  onPlanSave?: () => void;
  onPlanClose?: () => void;
  /** 下見の間だけ：足した・直したプランをこの端末に置いている（真なら「見本の値に戻す」を出す） */
  plansStored?: boolean;
  onPlansReset?: () => void;
}
export interface OpsCatalogViewProps extends CatalogDialogProps {
  tab: CatalogTab;
  onTab?: (tab: CatalogTab) => void;
  abilities: readonly CatalogAbility[];
  duties: readonly CatalogDuty[];
  hooks: readonly CatalogHook[];
  /** フックの表で最初に押してある絞り込みの札（無ければ「すべて」） */
  hooksFilter?: string;
  /** 「フックを足す」の小窓（開いているときだけ中身を持つ） */
  hookNew?: HookDraft | null;
  templates: readonly CatalogTemplate[];
  skills: readonly CatalogSkill[];
  plans: readonly CatalogPlan[];
  /** プランの定義の版（「v1 ・ 11/01」） */
  planVersion: string;
  /** プランを変える案を作る画面の道（配るもの › プラン） */
  plansHref: string;
  /** 「おすすめにする」の確かめの小窓：おすすめにしようとしているプランの鍵（開いているときだけ持つ） */
  recommendAsk?: PlanKey | null;
  /** 版を出す確かめの小窓（開いているときだけ中身を持つ） */
  release?: ReleaseDraft | null;
  /** 中身を開いているスキルの id（開いていなければ持たない） */
  openAbility?: string | null;
  onCreate?: (tab: CatalogTab) => void;
  onRelease?: (id: string) => void;
  onOpen?: (id: string) => void;
  onOpenClose?: () => void;
  onStop?: (id: string) => void;
  onTogglePlan?: (id: string, plan: PlanKey, on: boolean) => void;
  onReleaseConfirm?: () => void;
  onReleaseClose?: () => void;
  onHookEdit?: (id: string) => void;
  onHookToggle?: (id: string, on: boolean) => void;
  onHookNewSave?: () => void;
  onHookNewClose?: () => void;
  /** プランの行の「おすすめにする」を押したとき（確かめの小窓を開く） */
  onRecommend?: (plan: PlanKey) => void;
  onRecommendConfirm?: () => void;
  onRecommendClose?: () => void;
}

const noop = () => undefined;
/** 頭のボタンの字（タブごと） */
const CREATE_LABEL: Record<CatalogTab, string> = {
  abilities: "スキルを作る",
  duties: "くり返すチケットのひな形を作る",
  hooks: "フックを足す",
  templates: "テンプレを作る",
  skills: "目標スキルを作る",
  plans: "プランを足す",
};

/** 配るプランの札。並びと名前は「プランの定義」のとおり */
function PlanBadges({ plans, defs }: { plans: readonly PlanKey[]; defs: readonly PlanName[] }) {
  return (
    <Inline>
      {defs
        .filter((d) => plans.includes(d.key))
        .map((d) => (
          <Badge key={d.key} tone={d.key === "free" ? "neutral" : "progress"}>
            {d.name}
          </Badge>
        ))}
    </Inline>
  );
}

function ReleaseButton({ name, onClick }: { name: string; onClick: (() => void) | undefined }) {
  return (
    <Button
      size="sm"
      variant="outlined"
      icon={<Upload size={14} />}
      aria-label={`${name} の新しい版を出す`}
      onClick={onClick ?? noop}
    >
      版を出す
    </Button>
  );
}

type Acts = Pick<OpsCatalogViewProps, "onRelease" | "onOpen" | "onStop" | "onTogglePlan">;
const releaseOf = (a: Acts, id: string) => (a.onRelease ? () => a.onRelease?.(id) : undefined);

/** 行の「版を出す」の列（くり返すチケットのひな形・テンプレ・目標スキルで同じ） */
function releaseColumn<R extends { id: string; name: string }>(acts: Acts): RespColumn<R> {
  return {
    key: "act",
    header: "操作",
    card: "action",
    cell: (r) => <ReleaseButton name={r.name} onClick={releaseOf(acts, r.id)} />,
  };
}

/** 配るプランで絞る札（「プランの定義」の並びのとおり）。配るプランを持つ行の表で同じ */
function planFilters<R extends { plans: readonly PlanKey[] }>(defs: readonly PlanName[]): OpsFilter<R>[] {
  return defs.map((d) => ({ key: d.key, label: d.name, test: (r: R) => r.plans.includes(d.key) }));
}

function TablePanel<R>({
  caption,
  name,
  lead,
  foot,
  empty,
  columns,
  rows,
  rowKey,
  filters,
  filtersLabel,
  filter,
  find,
  text,
}: {
  caption: string;
  /** 探す欄の name に使う半角の短い名前 */
  name: string;
  lead: ReactNode;
  foot?: ReactNode;
  /** 0 件のときの題 */
  empty: string;
  columns: RespColumn<R>[];
  rows: readonly R[];
  rowKey: (r: R) => string;
  filters?: readonly OpsFilter<R>[];
  filtersLabel?: string;
  /** 最初に押してある札の key */
  filter?: string;
  find: string;
  text: (r: R) => string;
}) {
  if (rows.length === 0) return <Empty title={empty}>{lead}</Empty>;
  return (
    <Stack>
      <Note>{lead}</Note>
      <OpsList
        stack="wide"
        caption={caption}
        name={name}
        columns={columns}
        rows={rows}
        rowKey={rowKey}
        find={find}
        text={text}
        {...(filters ? { filters, filtersLabel: filtersLabel ?? "配るプラン" } : {})}
        {...(filter ? { filter } : {})}
      />
      {foot ? <Callout>{foot}</Callout> : null}
    </Stack>
  );
}

function dutyColumns(acts: Acts, defs: readonly PlanName[]): RespColumn<CatalogDuty>[] {
  return [
    { key: "name", header: "くり返すチケットのひな形", card: "title", cell: (r) => r.name },
    { key: "ability", header: "使うスキル", nowrap: true, cell: (r) => r.ability },
    { key: "version", header: "版", nowrap: true, cell: (r) => r.version },
    { key: "plans", header: "配るプラン", cell: (r) => <PlanBadges plans={r.plans} defs={defs} /> },
    { key: "using", header: "使っているワークスペース", num: true, cell: (r) => r.using },
    releaseColumn(acts),
  ];
}

function templateColumns(acts: Acts, defs: readonly PlanName[]): RespColumn<CatalogTemplate>[] {
  return [
    { key: "name", header: "テンプレ", card: "title", cell: (r) => r.name },
    { key: "use", header: "使いみち", cell: (r) => r.use },
    { key: "version", header: "版", nowrap: true, cell: (r) => r.version },
    { key: "plans", header: "配るプラン", cell: (r) => <PlanBadges plans={r.plans} defs={defs} /> },
    releaseColumn(acts),
  ];
}

function skillColumns(acts: Acts, defs: readonly PlanName[]): RespColumn<CatalogSkill>[] {
  return [
    { key: "name", header: "目標スキル", card: "title", cell: (r) => r.name },
    { key: "industry", header: "業種", nowrap: true, cell: (r) => r.industry },
    { key: "decides", header: "何を決めるか", cell: (r) => r.decides },
    { key: "version", header: "版", nowrap: true, cell: (r) => r.version },
    { key: "plans", header: "配るプラン", cell: (r) => <PlanBadges plans={r.plans} defs={defs} /> },
    { key: "using", header: "使っているワークスペース", num: true, cell: (r) => r.using },
    releaseColumn(acts),
  ];
}

function ReleaseConfirm({ p }: { p: OpsCatalogViewProps }) {
  const d = p.release;
  if (!d) return null;
  return (
    <Confirm
      open
      tone="primary"
      title={`${d.name} の ${d.to} を配りますか`}
      description={
        d.from
          ? `いまの版は ${d.from} です。${d.to_plans}の、使っているワークスペース ${d.using} か所に、配った時から効きます。`
          : `まだ配っていない下書きです。配ると、${d.to_plans}のワークスペースで使えるようになります。`
      }
      caution={[
        "配った版は取り消せません。戻すときは、前の中身で新しい版を配ります。",
        ...(d.outward ? [d.outward] : []),
      ]}
      confirmLabel="新しい版を配る"
      onOpenChange={(o) => {
        if (!o) p.onReleaseClose?.();
      }}
      onConfirm={p.onReleaseConfirm ?? noop}
    />
  );
}

/** 「止める」の確かめ（全部のワークスペースで、このスキルが使えなくなるため） */
function StopConfirm({ p }: { p: OpsCatalogViewProps }) {
  const row = p.stopAsk ? p.abilities.find((a) => a.id === p.stopAsk) : undefined;
  if (!row) return null;
  return (
    <Confirm
      open
      title={`${row.name} を止めますか`}
      description={`配るのを止めます。使っているワークスペース ${row.using} か所で、このスキルが使えなくなります。`}
      caution={["実行の途中のチケットは、止まったままになります。もう一度配るときは、新しい版を出します。"]}
      confirmLabel="配るのを止める"
      onOpenChange={(o) => {
        if (!o) p.onStopClose?.();
      }}
      onConfirm={p.onStopConfirm ?? noop}
    />
  );
}

/** 入れて決める小窓（フック・作る・アップロード・プラン）。開いている物だけを出す */
function FormDialogs({ p }: { p: OpsCatalogViewProps }) {
  const same = p.upload?.read ? p.abilities.find((a) => a.name === p.upload?.read?.name) : undefined;
  return (
    <>
      {p.hookNew ? (
        <HookDialog
          draft={p.hookNew}
          errors={p.hookErrors}
          onChange={p.onHookNewChange}
          onClose={p.onHookNewClose}
          onSave={p.onHookNewSave}
        />
      ) : null}
      {p.createDraft ? (
        <CreateDialog
          draft={p.createDraft}
          errors={p.createErrors}
          plans={p.plans}
          abilityNames={p.abilities.filter((a) => a.state !== "stopped").map((a) => a.name)}
          onChange={p.onCreateChange}
          onSave={p.onCreateSave}
          onClose={p.onCreateClose}
        />
      ) : null}
      {p.upload ? (
        <UploadDialog
          state={p.upload}
          sameNow={same ? abilityNow(same) : undefined}
          sameNext={same ? abilityNext(same) : undefined}
          onPick={p.onUploadPick}
          onHow={p.onUploadHow}
          onRename={p.onUploadRename}
          onSameSave={p.onUploadSameSave}
          onClose={p.onUploadClose}
        />
      ) : null}
      {p.planDraft ? (
        <PlanDialog
          draft={p.planDraft}
          errors={p.planErrors}
          plans={p.plans}
          onChange={p.onPlanChange}
          onSave={p.onPlanSave}
          onClose={p.onPlanClose}
        />
      ) : null}
    </>
  );
}

export function OpsCatalogView(p: OpsCatalogViewProps) {
  const acts: Acts = {
    ...(p.onRelease ? { onRelease: p.onRelease } : {}),
    ...(p.onOpen ? { onOpen: p.onOpen } : {}),
    ...(p.onStop ? { onStop: p.onStop } : {}),
    ...(p.onTogglePlan ? { onTogglePlan: p.onTogglePlan } : {}),
  };
  const hookActs: HookActs = {
    ...(p.onHookEdit ? { onHookEdit: p.onHookEdit } : {}),
    ...(p.onHookToggle ? { onHookToggle: p.onHookToggle } : {}),
  };
  const create = CREATE_LABEL[p.tab];
  const opened = p.openAbility ? p.abilities.find((a) => a.id === p.openAbility) : undefined;
  return (
    <PageBody labelledBy="ops-catalog-title">
      <PageHeader
        id="ops-catalog-title"
        title="配るもの"
        sub="運営が配るものの版を出し、どのプランに配るかを決める所です。全部のワークスペースに効きます"
        actions={
          <HeadActs>
            {p.tab === "abilities" ? (
              <Button variant="outlined" icon={<Upload size={14} />} onClick={() => p.onUpload?.()}>
                スキルをアップロード
              </Button>
            ) : null}
            <Button icon={<Plus size={14} />} onClick={() => p.onCreate?.(p.tab)}>
              {create}
            </Button>
          </HeadActs>
        }
      />
      <Stack>
        <TabsScroll>
          <Tabs
            label="配るものの種類"
            value={p.tab}
            onValueChange={(v) => p.onTab?.(v as CatalogTab)}
            items={[
              {
                value: "abilities",
                label: `スキル ${p.abilities.length}`,
                panel: (
                  <TablePanel
                    caption="運営が配るスキル"
                    name="abilities"
                    empty="まだ配るスキルがありません"
                    lead={
                      p.abilities.length === 0
                        ? "作って配ると、選んだプランのワークスペースの人が、自分のAIで使えるようになります。"
                        : "自分のAIが、チケットに対して実行できる事です（チケットを作る・メールを送る など）。運営が作って配り、ワークスペースの人が自分のAIで使います。中身を直せるのは運営だけです。"
                    }
                    foot="外に出るスキル（メールを送る・請求書を作る・X に投稿する など）は、実行の前に人の承認を挟みます。外に出ないスキル（チケットを作る・台帳に入れる など）は、承認なしで実行できます。"
                    columns={abilityColumns(acts, p.plans)}
                    rows={p.abilities}
                    rowKey={(r) => r.id}
                    filters={ABILITY_FILTERS}
                    filtersLabel="状態"
                    find="スキルの名前・すること・要るログイン情報で探す"
                    text={abilityText}
                  />
                ),
              },
              {
                value: "duties",
                label: `くり返すチケットのひな形 ${p.duties.length}`,
                panel: (
                  <TablePanel
                    caption="運営が配るくり返すチケットのひな形"
                    name="duties"
                    filters={planFilters<CatalogDuty>(p.plans)}
                    find="ひな形の名前・使うスキルで探す"
                    text={(r) => `${r.name} ${r.ability} ${r.version}`}
                    empty="まだ配るくり返すチケットのひな形がありません"
                    lead="決まった時にくり返すチケットの、出来合いの形です（何を・どのスキルで実行するか）。運営が配り、ワークスペースの人が「使う」を選ぶと、決まった時にチケットが起きて自分のAIが実行します。テンプレとの違い：こちらは「何の仕事をくり返すか」、テンプレは「作る物の書式」です。"
                    columns={dutyColumns(acts, p.plans)}
                    rows={p.duties}
                    rowKey={(r) => r.id}
                  />
                ),
              },
              {
                value: "hooks",
                label: `フック ${p.hooks.length}`,
                panel: (
                  <TablePanel
                    caption="運営のフック"
                    name="hooks"
                    filters={HOOK_FILTERS}
                    filtersLabel="状態"
                    {...(p.hooksFilter ? { filter: p.hooksFilter } : {})}
                    find="フックの名前・何をするか・かける先で探す"
                    text={hookText}
                    empty="まだフックをかけていません"
                    lead="仕組みで止める物です。かけるのは運営だけで、ワークスペースの人は外せません。スキルごと・ワークスペースごと・全部 のどれかにかけます。"
                    foot="言葉で書いた決まりは、ここには置きません。やり方・決まりの文はワークスペースがナレッジに書き、確実に止める物だけを運営がフックでかけます。止まった時は、チケットの右の詳細に「運営の決まりで止まっています」と訳が出ます。"
                    columns={hookColumns(hookActs)}
                    rows={p.hooks}
                    rowKey={(r) => r.id}
                  />
                ),
              },
              {
                value: "templates",
                label: `テンプレ ${p.templates.length}`,
                panel: (
                  <TablePanel
                    caption="運営が配るテンプレ"
                    name="templates"
                    filters={planFilters<CatalogTemplate>(p.plans)}
                    find="テンプレ・使いみちで探す"
                    text={(r) => `${r.name} ${r.use} ${r.version}`}
                    empty="まだ配るテンプレがありません"
                    lead="スキルが作る物の書式です（請求書の並び・メールの文の形 など）。運営が配り、スキルが実行の時に読みます。ワークスペースは写して自分用に直せます。くり返すチケットのひな形との違い：こちらは「どんな形で作るか」だけで、いつ・何の仕事をするかは持ちません。"
                    foot="ほかのワークスペースが作ったものは、自動では配りません。そのワークスペースが「公開する」と決めたものだけが、匿名化と運営の審査を通ってここに入ります。"
                    columns={templateColumns(acts, p.plans)}
                    rows={p.templates}
                    rowKey={(r) => r.id}
                  />
                ),
              },
              {
                value: "skills",
                label: `目標スキル ${p.skills.length}`,
                panel: (
                  <TablePanel
                    caption="目標スキル"
                    name="skills"
                    filters={planFilters<CatalogSkill>(p.plans)}
                    find="目標スキル・業種・何を決めるかで探す"
                    text={(r) => `${r.name} ${r.industry} ${r.decides} ${r.version}`}
                    empty="まだ配る目標スキルがありません"
                    lead="目標の立て方の型です（業種ごとの工程・数・ふりかえりの観点）。運営が配り、ワークスペースの人が目標を組む時に自分のAIが読みます。スキルとの違い：スキルはチケットに対して実行する事、目標スキルは目標の形を決めるだけで、チケットは実行しません。"
                    foot="ワークスペースの目標の画面には「どの目標スキルで組んだか」が出ます。目標スキルを直しても、ワークスペースの目標は版を上げるまで変わりません。"
                    columns={skillColumns(acts, p.plans)}
                    rows={p.skills}
                    rowKey={(r) => r.id}
                  />
                ),
              },
              {
                value: "plans",
                label: `プランの定義 ${p.plans.length}`,
                panel: (
                  <TablePanel
                    caption="プランの定義"
                    name="plans"
                    find="プラン・配るもので探す"
                    text={(r) => `${r.name} ${r.price} ${r.gives}`}
                    empty="プランがありません"
                    lead={
                      <>
                        {
                          "プランごとの値段・上限・配るものです。運営が決め、ここで足した・直した・おすすめにしたプランが、利用者の「支払い方法を登録する」画面のプランの並びにそのまま出ます（おすすめは 1 つだけで、札「おすすめ」が付き最初から選ばれます）。"
                        }
                        {`いまの版は ${p.planVersion}。上限と配るものを変えるときは `}
                        <TextLink href={p.plansHref}>プランを変える案を作る</TextLink>
                        {" から（案を作る人と決める人を分けます）。"}
                        {p.plansStored ? (
                          <>
                            {" 下見の間だけ、足した・直したプランをこの端末に置いています。 "}
                            <Button size="sm" variant="outlined" onClick={() => p.onPlansReset?.()}>
                              見本の値に戻す
                            </Button>
                          </>
                        ) : null}
                      </>
                    }
                    foot="プランは運営が決めます。ワークスペースの中の決まり（誰が作れるか・承認が要るか）は、そのワークスペースの管理者が決めます。"
                    columns={planColumns({ onRecommend: p.onRecommend, onPlanEdit: p.onPlanEdit })}
                    rows={p.plans}
                    rowKey={(r) => r.key}
                  />
                ),
              },
            ]}
          />
        </TabsScroll>
      </Stack>
      {opened && !p.release && !p.stopAsk ? <AbilityDialog row={opened} acts={acts} onClose={p.onOpenClose} /> : null}
      <FormDialogs p={p} />
      <ReleaseConfirm p={p} />
      <StopConfirm p={p} />
      <RecommendConfirm
        plans={p.plans}
        ask={p.recommendAsk ?? null}
        onConfirm={p.onRecommendConfirm}
        onClose={p.onRecommendClose}
      />
    </PageBody>
  );
}
