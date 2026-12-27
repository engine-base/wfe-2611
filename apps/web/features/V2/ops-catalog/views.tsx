"use client";
// 運営：配るもの /ops/catalog（K-2011・D-027・D-037・D-026・D-076.10・D-077.5）。見た目だけ（値は props・口は呼ばない）
//   運営が配る スキル・くり返すチケットのひな形・テンプレ・目標スキルを版で持ち、プランごとに出し分ける。プランの定義もここで見る。
//   フック＝仕組みで止める物（実行させない・実行の前に人の承認が要る・決まった時間は外に出さない）。かけるのは運営だけ。
//   前の「ルール」のタブを作り替えた（決める人 2026-12-27：言葉のルールは置かない。表と「フックを足す」の小窓は hooks.tsx）。
//   スキル＝利用者が自分のAIでチケットに対して実行できる事。運営が管理して配る（表と行の中身は abilities.tsx）。
//   版を出す前には確かめの小窓（Confirm）を挟む（全部のワークスペースに効くため）。
//   6 つの種類はどれも、今の運営の画面と同じ表（絞り込みの札・探す欄・幅で出し分ける表＝features/V2/ops-list.tsx の OpsList）。スキルも同じ表で出す
import { Plus, Upload } from "lucide-react";
import type { ReactNode } from "react";
import { Badge, Button, Callout, Confirm } from "@/components/k";
import { Empty, PageBody, PageHeader, Tabs } from "@/components/k";
import { TextLink } from "@/components/k";
import { type RespColumn } from "@/features/F12/shared/resp-table";
import { HeadActs } from "@/features/V2/head-acts";
import { ABILITY_FILTERS, AbilityDialog, abilityColumns } from "./abilities";
import { type CatalogAbility, type PlanKey, type PlanName } from "./abilities";
import { HOOK_FILTERS, HookDialog, hookColumns, hookText } from "./hooks";
import { type CatalogHook, type HookActs, type HookDraft } from "./hooks";
import { OpsList, type OpsFilter } from "@/features/V2/ops-list";
import { Inline, Note, Stack } from "@/features/V2/parts";
import { TabsScroll } from "@/features/V2/tabs-scroll";

export type { AbilityBody, AbilityOut, AbilityState, CatalogAbility, PlanKey, PlanName } from "./abilities";
export type { CatalogHook, HookAction, HookDraft, HookScope, HookState } from "./hooks";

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
export interface OpsCatalogViewProps {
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
}

const noop = () => undefined;
/** 作れるタブと、頭のボタンの字（プランの定義は、ここでは作らない） */
const CREATE_LABEL: Partial<Record<CatalogTab, string>> = {
  abilities: "スキルを作る",
  duties: "くり返すチケットのひな形を作る",
  hooks: "フックを足す",
  templates: "テンプレを作る",
  skills: "目標スキルを作る",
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

const PLAN_COLUMNS: RespColumn<CatalogPlan>[] = [
  { key: "plan", header: "プラン", card: "title", cell: (r) => r.name },
  { key: "price", header: "月の値段（税別）", num: true, cell: (r) => r.price },
  { key: "places", header: "ワークスペース", num: true, cell: (r) => r.places },
  { key: "people", header: "人数", nowrap: true, cell: (r) => r.people },
  { key: "abilities", header: "スキル", nowrap: true, cell: (r) => r.abilities },
  { key: "duties", header: "くり返すチケット", nowrap: true, cell: (r) => r.duties },
  { key: "runs", header: "自分で動く回数（1 日）", nowrap: true, cell: (r) => r.runs },
  { key: "gives", header: "配るもの", cell: (r) => r.gives },
];

function ReleaseConfirm({ p }: { p: OpsCatalogViewProps }) {
  const d = p.release;
  if (!d) return null;
  return (
    <Confirm
      open
      tone="primary"
      title={`${d.name} の ${d.to} を配りますか`}
      description={`いまの版は ${d.from} です。${d.to_plans}の、使っているワークスペース ${d.using} か所に、配った時から効きます。`}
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
        {...(create
          ? {
              actions: (
                <HeadActs>
                  <Button icon={<Plus size={14} />} onClick={() => p.onCreate?.(p.tab)}>
                    {create}
                  </Button>
                </HeadActs>
              ),
            }
          : {})}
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
                        : "利用者が自分のAIで、チケットに対して実行できる事です。運営が管理して配り、ワークスペースの人は自分のAIで使います。中身を直せるのは運営だけです。"
                    }
                    foot="外に出るスキル（メールを送る・請求書を作る・X に投稿する など）は、実行の前に人の承認を挟みます。外に出ないスキル（チケットを作る・台帳に入れる など）は、承認なしで実行できます。"
                    columns={abilityColumns(acts, p.plans)}
                    rows={p.abilities}
                    rowKey={(r) => r.id}
                    filters={ABILITY_FILTERS}
                    filtersLabel="状態"
                    find="スキルの名前・すること・外部サービスで探す"
                    text={(r) => `${r.name} ${r.summary} ${r.version} ${r.services}`}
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
                    lead="決まった時にくり返すチケットのひな形です。チケットの側に置き、自分のAIがスキルで実行します。ワークスペースは「使う・使わない」だけを選びます。写せば自分用に直せます。"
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
                    lead="スキルが作るものの書式です。ワークスペースは写して自分用にできます。"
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
                    lead="目標の立て方・工程・数・ふりかえりの観点の型です。"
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
                        {`${p.planVersion}。値段と上限と配るもの。変えるときは `}
                        <TextLink href={p.plansHref}>プランを変える案を作る</TextLink>
                        {" から（案を作る人と決める人を分けます）。"}
                      </>
                    }
                    foot="プランは運営が決めます。ワークスペースの中の決まり（誰が作れるか・承認が要るか）は、そのワークスペースの管理者が決めます。"
                    columns={PLAN_COLUMNS}
                    rows={p.plans}
                    rowKey={(r) => r.key}
                  />
                ),
              },
            ]}
          />
        </TabsScroll>
      </Stack>
      {opened && !p.release ? <AbilityDialog row={opened} acts={acts} onClose={p.onOpenClose} /> : null}
      {p.hookNew ? <HookDialog draft={p.hookNew} onClose={p.onHookNewClose} onSave={p.onHookNewSave} /> : null}
      <ReleaseConfirm p={p} />
    </PageBody>
  );
}
