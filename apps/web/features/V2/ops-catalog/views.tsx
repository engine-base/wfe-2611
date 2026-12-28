"use client";
// 運営：配るもの /ops/skills（K-2011・D-027・D-037・D-026・D-076.10・D-077.5）。見た目だけ（値は props・口は呼ばない）
//   運営が配る スキル・フック・テンプレを版で持ち、プランごとに出し分ける。
//   プランそのもの（名前・値段・上限・おすすめ）はここには置かない（決める人 2026-12-27「プランは配るものではない」）。決めるのは「プラン」の画面（下絵 v2-ops-plans）で、ここはそのプランの中から配る先を選ぶだけ。
//   フック＝仕組みで止める物（実行させない・実行の前に人の承認が要る・決まった時間は外に出さない）。かけるのは運営だけ。
//   前の「ルール」のタブを作り替えた（決める人 2026-12-27：言葉のルールは置かない。表と「フックを足す」の小窓は hooks.tsx・1 件の中身は hook-detail.tsx）。
//   スキル＝利用者が自分のAIでチケットに対して実行できる事。運営が管理して配る（表は abilities.tsx）。
//   行を押すと、1 件の中身が本体のチケットの詳細と同じ形で開く（右の窓 → 中央の窓 → 頁。器は item-detail.tsx・どれを開いているかは open-detail.tsx）。
//     頁で開いている間は、この画面の題とタブを出さず、頁だけを出す（本体のチケットの詳細の頁と同じ：見出しは 1 件の題名）。
//   版を出す前には確かめの小窓（Confirm）を挟む（全部のワークスペースに効くため）。
//   タブを開いた頭に、そのタブが何で・誰が何のために使うかを 1 行で出す（決める人 2026-12-27「そもそもこれ見えないんだけど」。重なって見える物は違いも書く）。
//   頭のボタンと行の操作は、押すと小窓が開き、決めると表の行が替わる（値と小窓は入れ物 host.tsx が持つ・ここは描くだけ）。
//   スキルを作る入口は 2 つ（決める人 2026-12-27「スキルを作る所を、Claude のスキルの形に」）：「自分のAI と話して作る」と「zip を上げる」。
//     「スキルを作る」の小窓は無い。どちらも下書きの行ができ、スキルのフォルダの形（左に SKILL.md・references/・assets/・scripts/ の並び・右に開いたファイル：skill-folder-view.tsx）で開く。
//     中身を見る画面と作る画面は同じ 1 つ（器は item-detail.tsx のまま・本文の所がフォルダ）。版を出す前に、頼み方の例で試した結果（スキルあり・なしの比べ）が見える。
//   どのスキルがどのテンプレを使えるかは、スキルの側で決める（決める人 2026-12-27「スキルから選ぶようにする」：スキルの中身と作る所の「使えるテンプレ」template-pick.tsx）。
//     テンプレの一覧の列と中身の項目の行「使っているスキル」は、その結果を出すだけ。スキルが使っている間は、テンプレを止められない。
//   テンプレの正本はデザイン（決める人 2026-12-27「デザインとかで作って、その時にいろんな形式に変えられるようにする」）：組み方と差し込む欄を値で持ち、行を押すと 1 件の中身の本文の所に、字と線で出る（画像は使わない）。
//     形式（PDF・Word・HTML・メールの文 など）は 1 つに固定せず、「取り出す」で選ぶ。手元のファイルを上げた時は、それを元にデザインに起こす。
//     そこから「中身を直す」「版を出す」（templates.tsx・template-detail.tsx・template-form.tsx・template-design.ts・template-out.ts・template-file.ts）。
//   くり返すチケットのひな形は置かない（決める人 2026-12-27：くり返すか・いつくり返すかは、チケットの詳細の中で決める）。
//   タブは 3 つ（スキル・フック・テンプレ）。目標スキルのタブは置かない（決める人 2026-12-27「目標スキルとスキルを別々にする必要はない」）：
//     目標の立て方の型もスキルの 1 つで、タグ「目標」が付く（業種もタグ）。
//   タグはマスターで持つ（足す・名前と色を変える・並べ替える・消す：スキルのタブの「タグを管理する」の小窓 tag-manage.tsx・決まりは tags.ts）。
//   スキルにタグを当てはめる：「zip を上げる」の小窓と、開いた中身の項目の行で選ぶ（いくつでも・その場で新しいタグも足せる：tag-pick.tsx）。
//   スキルの一覧は、列にタグ・タグの札で絞れる・「タグごとにまとめる」で区切りに分けられる（ability-panel.tsx・計算は ability-filter.ts）。
//   どれも今の運営の画面と同じ表（絞り込みの札・探す欄・幅で出し分ける表）：条件を重ねて絞る filter-list.tsx の 1 つ
import { Plus, Sparkles, Upload } from "lucide-react";
import { Button, Callout, Confirm } from "@/components/k";
import { LoadingBody, PageBody, PageHeader, Tabs } from "@/components/k";
import { OpsLink } from "@/features/F12/ops/ops-parts";
import { HeadActs } from "@/features/V2/head-acts";
import { abilityNext, abilityNow } from "./abilities";
import { ABILITY_FILTER_NONE, type AbilityFilter } from "./ability-filter";
import { type AbilityPick } from "./ability-detail";
import { AbilityPanel } from "./ability-panel";
import { type CatalogAbility, type PlanKey } from "./abilities";
import { HOOK_FILTER_NONE, type HookFilter, type HookPlace } from "./hook-filter";
import { HookPanel } from "./hook-panel";
import { HookDialog } from "./hooks";
import { type CatalogHook, type HookActs, type HookDraft } from "./hooks";
import { FormDialog } from "./form-dialog";
import { type DetailPlace } from "./item-detail";
import { CatalogDetail, detailOnPage } from "./open-detail";
import { type AbilityPatch, type HookPatch } from "./shape";
import { TagManageDialog, type TagManageProps } from "./tag-manage";
import { tagUse } from "./tags";
import { type HookDraftErrors } from "./hooks";
import { TEMPLATE_FILTER_NONE, usedBy, type CatalogTemplate, type TemplateFilter } from "./template";
import { type TemplateForm, type TemplateFormErrors, type TemplatePatch } from "./template";
import { TemplateFormDialog } from "./template-form";
import { TemplatePanel } from "./templates";
import { type UploadHow, type UploadState } from "./upload";
import { UploadDialog } from "./upload-dialog";
import { type PlanDef } from "@/features/V2/plans-sample";
import { Note, Stack } from "@/features/V2/parts";
import { TabsScroll } from "@/features/V2/tabs-scroll";

export type {
  AbilityBody,
  AbilityGoal,
  AbilityOut,
  AbilityState,
  CatalogAbility,
  PlanKey,
  PlanName,
} from "./abilities";
export type { CatalogHook, HookAction, HookDraft, HookScope, HookState } from "./hooks";
export type { HookFilter, HookPlace } from "./hook-filter";
export type { AbilityFilter } from "./ability-filter";
export type { CatalogTemplate } from "./template";
export type { CatalogTag, TagManage } from "./tags";

/** abilities＝スキル（自分のAIがチケットに対して実行できる事。目標の立て方の型もここ）／hooks＝フック（仕組みで止める物）／templates＝テンプレ */
export type CatalogTab = "abilities" | "hooks" | "templates";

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
  /** フックの版（字を「配る」でなく「かける」にする） */
  hook?: boolean;
  /** スキルの版：いまの中身では、まだ頼み方の例で試していない（確かめに 1 行足す） */
  untried?: boolean;
}
/** その場でタグを足した所：upload＝「zip を上げる」の小窓／ability＝開いたスキルの中身 */
export type TagQuickWhere = "upload" | "ability";
/** 押して動く小窓の値と口（どれも入れ物 host.tsx が持つ。開いているときだけ中身を持つ） */
export interface CatalogDialogProps {
  /** フックの小窓の欄ごとの誤り */
  hookErrors?: HookDraftErrors;
  onHookNewChange?: (next: HookDraft) => void;
  /** 「下書きを書いてもらう」を押した（「自分のAI と話して作る」で開いた下書き） */
  onAbilityTalk?: (id: string) => void;
  /** 「頼み方の例で試す」を押した（試すだけでは版は変わらない） */
  onAbilityTry?: (id: string) => void;
  /** 状態の入口だけが使う：開いたスキルのフォルダで、最初に開くファイルの道（「references/tone.md」） */
  abilityFile?: string;
  /** 状態の入口だけが使う：開いたスキルの中身で、選ぶ窓を開いた形で描く項目の行 */
  abilityPick?: AbilityPick;
  /** その場で新しいタグを足す（「zip を上げる」の小窓・開いたスキルの中身から。足せたら、そこにそのまま付く） */
  onTagQuick?: (where: TagQuickWhere, name: string) => void;
  /** その場で足そうとしたタグの名前の誤り（欄の下に出す） */
  tagQuickError?: string | undefined;
  /** 「zip を上げる」の小窓 */
  upload?: UploadState | null;
  /** アップロードするスキルに付けるタグを選び直した */
  onUploadTags?: (ids: string[]) => void;
  onUpload?: () => void;
  /** ファイルを選んだ（名前と、選んだファイル。「見本の zip で試す」は名前だけ） */
  onUploadPick?: (name: string, file?: File) => void;
  /** 「見本の zip で試す」で入れる見本のファイルの名前 */
  uploadSample?: string;
  onUploadHow?: (how: UploadHow) => void;
  onUploadRename?: (name: string) => void;
  onUploadSameSave?: () => void;
  onUploadClose?: () => void;
  /** 「止める」の確かめの小窓：止めようとしているスキルの id */
  stopAsk?: string | null;
  onStopConfirm?: () => void;
  onStopClose?: () => void;
  /** テンプレの一覧にいま掛かっている条件（無ければ何も掛けていない） */
  templateFilter?: TemplateFilter;
  onTemplateFilter?: (next: TemplateFilter) => void;
  /** 中身を開いているテンプレの id と、見ている版（「v2」。無ければいちばん新しい版） */
  openTemplate?: string | null;
  templateShown?: string | null;
  /** 状態の入口だけが使う：開いたテンプレの「取り出す」の形式の一覧を、開いた形で描く */
  templateTake?: boolean;
  onTemplateOpen?: (id: string) => void;
  onTemplateClose?: () => void;
  onTemplateVersion?: (v: string) => void;
  /** 「テンプレを作る」「直す」の小窓 */
  templateForm?: TemplateForm | null;
  templateErrors?: TemplateFormErrors;
  onTemplateEdit?: (id: string) => void;
  /** 開いたテンプレの中身でその場で直した（直した欄だけを受ける） */
  onTemplatePatch?: (id: string, patch: TemplatePatch) => void;
  onTemplateFormChange?: (next: TemplateForm) => void;
  /** 小窓でファイルを選んだ（入れ物が読んで、デザインに起こす） */
  onTemplateFile?: (file: File) => void;
  /** 小窓で「ファイルなしで、メールの文をここで書く」を押した */
  onTemplateWrite?: () => void;
  onTemplateFormSave?: () => void;
  onTemplateFormClose?: () => void;
  /** 状態の入口だけが使う：版を配る確かめを開いているテンプレの id */
  releaseTemplate?: string | null;
  /** 「止める」の確かめを開いているテンプレの id（スキルが使っている間は、止められない訳を出す） */
  templateStopAsk?: string | null;
  onTemplateStop?: (id: string) => void;
  onTemplateStopConfirm?: () => void;
  onTemplateStopClose?: () => void;
}
export interface OpsCatalogViewProps extends CatalogDialogProps, TagManageProps {
  tab: CatalogTab;
  onTab?: (tab: CatalogTab) => void;
  abilities: readonly CatalogAbility[];
  /** スキルの一覧にいま掛かっている条件と、タグごとにまとめるか（無ければ何も掛けていない） */
  abilityFilter?: AbilityFilter;
  onAbilityFilter?: (next: AbilityFilter) => void;
  hooks: readonly CatalogHook[];
  /** フックの一覧にいま掛かっている条件（無ければ何も掛けていない） */
  hookFilter?: HookFilter;
  onHookFilter?: (next: HookFilter) => void;
  /** フックをかけられるワークスペース（絞り込みの選ぶ欄の中身） */
  hookPlaces: readonly HookPlace[];
  /** 「フックを足す」の小窓（開いているときだけ中身を持つ） */
  hookNew?: HookDraft | null;
  templates: readonly CatalogTemplate[];
  /** 配る先に選べるプラン（「プラン」の画面で決めた並びと名前。下見の間は features/V2/plans-store.ts の置き場から読む） */
  plans: readonly PlanDef[];
  /** 「プラン」の画面の道（下絵 v2-ops-plans） */
  plansHref: string;
  /** 1 件を頁で開く道 */
  itemHref: (id: string) => string;
  /** 版を出す確かめの小窓（開いているときだけ中身を持つ） */
  release?: ReleaseDraft | null;
  /** 中身を開いているスキルの id（開いていなければ持たない） */
  openAbility?: string | null;
  /** 開いた 1 件の開き方（右の窓・中央の窓・頁）。無ければ右の窓 */
  place?: DetailPlace;
  onPlace?: (place: DetailPlace) => void;
  /** 開いた中身でその場で直した（直した欄だけを受ける） */
  onAbilityEdit?: (id: string, patch: AbilityPatch) => void;
  /** 開いた中身でタグを付け外しした（版は変わらない） */
  onAbilityTags?: (id: string, tags: string[]) => void;
  /** 開いたスキルで見ている版（版の履歴の k。無ければ今の版） */
  abilityShown?: string | null;
  onAbilityVersion?: (k: string | null) => void;
  onCreate?: (tab: CatalogTab) => void;
  onRelease?: (id: string) => void;
  onOpen?: (id: string) => void;
  onOpenClose?: () => void;
  onStop?: (id: string) => void;
  onTogglePlan?: (id: string, plan: PlanKey, on: boolean) => void;
  onReleaseConfirm?: () => void;
  onReleaseClose?: () => void;
  /** 中身を開いているフックの id（開いていなければ持たない） */
  openHook?: string | null;
  onHookOpen?: (id: string) => void;
  onHookClose?: () => void;
  /** 開いたフックの中身でその場で直した（直した欄だけを受ける） */
  onHookPatch?: (id: string, patch: HookPatch) => void;
  onHookToggle?: (id: string, on: boolean) => void;
  onHookNewSave?: () => void;
  onHookNewClose?: () => void;
}

const noop = () => undefined;
const UNTRIED_CAUTION =
  "いまの中身では、まだ頼み方の例で試していません。中身の「試した結果」で、スキルあり・なしを比べてから配れます。";
/** 頭のボタンの字（タブごと） */
const CREATE_LABEL: Record<CatalogTab, string> = {
  abilities: "自分のAI と話して作る",
  hooks: "フックを足す",
  templates: "テンプレを作る",
};

type Acts = Pick<OpsCatalogViewProps, "onRelease" | "onOpen" | "onStop" | "onTogglePlan">;

function ReleaseConfirm({ p }: { p: OpsCatalogViewProps }) {
  const d = p.release;
  if (!d) return null;
  // フックは「配る」でなく「かける」。版をかけるまでは、直した中身も足した下書きも効かない
  const text = d.hook
    ? {
        title: `${d.name} の ${d.to} をかけますか`,
        now: `いまの版は ${d.from} です。${d.to_plans}の、かかっているワークスペース ${d.using} か所に、かけた時から効きます。`,
        first: `まだかけていない下書きです。かけると、${d.to_plans}に、かけた時から効きます。`,
        caution:
          "かけた版は取り消せません。戻すときは、前の中身で新しい版をかけます。急いで止めたい時は「止める」で、版とは別に効き目を切れます。",
        confirm: "新しい版をかける",
      }
    : {
        title: `${d.name} の ${d.to} を配りますか`,
        now: `いまの版は ${d.from} です。${d.to_plans}の、使っているワークスペース ${d.using} か所に、配った時から効きます。`,
        first: `まだ配っていない下書きです。配ると、${d.to_plans}のワークスペースで使えるようになります。`,
        caution: "配った版は取り消せません。戻すときは、前の中身で新しい版を配ります。",
        confirm: "新しい版を配る",
      };
  return (
    <Confirm
      open
      tone="primary"
      title={text.title}
      description={d.from ? text.now : text.first}
      caution={[text.caution, ...(d.outward ? [d.outward] : []), ...(d.untried ? [UNTRIED_CAUTION] : [])]}
      confirmLabel={text.confirm}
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

/** テンプレの「止める」の確かめ。スキルが 1 つでも使っている間は止められない：使っているスキルの名前と、先にする事を出す（押せる物は「やめる」だけ） */
function TemplateStop({ p }: { p: OpsCatalogViewProps }) {
  const row = p.templateStopAsk ? p.templates.find((t) => t.id === p.templateStopAsk) : undefined;
  if (!row) return null;
  const used = usedBy(row.id, p.abilities);
  if (used.length > 0) {
    return (
      <FormDialog title={`${row.name} は、いまは止められません`} onClose={p.onTemplateStopClose}>
        <Stack>
          <Callout tone="warn" title={`スキル ${used.length} 個が、このテンプレを使っています`}>
            {used.join("・")}
          </Callout>
          <Note>
            先に、そのスキルの中身の「使えるテンプレ」からこのテンプレを外し、スキルの新しい版を配ってください。どのスキルも使っていなければ、止められます。
          </Note>
        </Stack>
      </FormDialog>
    );
  }
  return (
    <Confirm
      open
      title={`${row.name} を止めますか`}
      description={`配るのを止めます。使っているワークスペース ${row.using} か所で、このテンプレが使えなくなります。`}
      caution={["ワークスペースが写して自分用に直した物は、そのまま残ります。もう一度配るときは、版を出します。"]}
      confirmLabel="配るのを止める"
      onOpenChange={(o) => {
        if (!o) p.onTemplateStopClose?.();
      }}
      onConfirm={p.onTemplateStopConfirm ?? noop}
    />
  );
}

/** 入れて決める小窓（フック・zip を上げる・テンプレ）。開いている物だけを出す */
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
      {p.upload ? (
        <UploadDialog
          state={p.upload}
          sameNow={same ? abilityNow(same) : undefined}
          sameNext={same ? abilityNext(same) : undefined}
          tags={p.tags}
          tagError={p.tagQuickError}
          onTags={p.onUploadTags}
          onTagNew={(name) => p.onTagQuick?.("upload", name)}
          onPick={p.onUploadPick}
          sample={p.uploadSample}
          onHow={p.onUploadHow}
          onRename={p.onUploadRename}
          onSameSave={p.onUploadSameSave}
          onClose={p.onUploadClose}
        />
      ) : null}
      {p.templateForm ? (
        <TemplateFormDialog
          form={p.templateForm}
          errors={p.templateErrors}
          plans={p.plans}
          onChange={p.onTemplateFormChange}
          onFile={p.onTemplateFile}
          onWrite={p.onTemplateWrite}
          onSave={p.onTemplateFormSave}
          onClose={p.onTemplateFormClose}
        />
      ) : null}
    </>
  );
}

/** 頭：題・この画面の説明・いまのタブで足すボタン（答えを待つ間は押せない） */
function CatalogHead({
  tab,
  plansHref,
  onUpload,
  onCreate,
  waiting = false,
}: {
  tab: CatalogTab;
  plansHref: string;
  onUpload?: () => void;
  onCreate?: () => void;
  waiting?: boolean;
}) {
  return (
    <PageHeader
      id="ops-catalog-title"
      title="配るもの"
      sub={
        <>
          {
            "運営が配るもの（スキル・フック・テンプレ）の版を出し、どのプランのワークスペースに配るかを選ぶ所です。全部のワークスペースに効きます。プランそのもの（名前・値段・上限・おすすめ）は "
          }
          <OpsLink href={plansHref}>プラン</OpsLink>
          {" の画面で決めます。"}
        </>
      }
      actions={
        <HeadActs>
          {tab === "abilities" ? (
            <Button variant="outlined" disabled={waiting} icon={<Upload size={14} />} onClick={onUpload}>
              zip を上げる
            </Button>
          ) : null}
          <Button
            disabled={waiting}
            icon={tab === "abilities" ? <Sparkles size={14} /> : <Plus size={14} />}
            onClick={onCreate}
          >
            {CREATE_LABEL[tab]}
          </Button>
        </HeadActs>
      }
    />
  );
}

/** 答えを待つ間：題・タブは出したまま、面の中だけを棒にする（数は出さない・K-2038） */
export function OpsCatalogLoading({
  tab,
  onTab,
  plansHref,
}: {
  tab: CatalogTab;
  onTab: (tab: CatalogTab) => void;
  plansHref: string;
}) {
  const panel = <LoadingBody shape="table" />;
  return (
    <PageBody labelledBy="ops-catalog-title">
      <CatalogHead tab={tab} plansHref={plansHref} waiting />
      <Stack>
        <TabsScroll>
          <Tabs
            label="配るものの種類"
            value={tab}
            onValueChange={(v) => onTab(v as CatalogTab)}
            items={[
              { value: "abilities", label: "スキル", panel },
              { value: "hooks", label: "フック", panel },
              { value: "templates", label: "テンプレ", panel },
            ]}
          />
        </TabsScroll>
      </Stack>
    </PageBody>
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
    ...(p.onHookOpen ? { onHookOpen: p.onHookOpen } : {}),
    ...(p.onHookToggle ? { onHookToggle: p.onHookToggle } : {}),
  };
  const dialogs = (
    <>
      <FormDialogs p={p} />
      <TagManageDialog p={p} useOf={(id) => tagUse(id, p.abilities)} />
      <ReleaseConfirm p={p} />
      <StopConfirm p={p} />
      <TemplateStop p={p} />
    </>
  );
  if (detailOnPage(p)) {
    return (
      <>
        <CatalogDetail p={p} />
        {dialogs}
      </>
    );
  }
  return (
    <PageBody labelledBy="ops-catalog-title">
      <CatalogHead
        tab={p.tab}
        plansHref={p.plansHref}
        onUpload={() => p.onUpload?.()}
        onCreate={() => p.onCreate?.(p.tab)}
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
                  <AbilityPanel
                    abilities={p.abilities}
                    plans={p.plans}
                    tags={p.tags}
                    filter={p.abilityFilter ?? ABILITY_FILTER_NONE}
                    onFilter={p.onAbilityFilter}
                    onTagManage={() => p.onTagManage?.(true)}
                    acts={acts}
                  />
                ),
              },
              {
                value: "hooks",
                label: `フック ${p.hooks.length}`,
                panel: (
                  <HookPanel
                    hooks={p.hooks}
                    abilities={p.abilities}
                    places={p.hookPlaces}
                    filter={p.hookFilter ?? HOOK_FILTER_NONE}
                    onFilter={p.onHookFilter}
                    acts={hookActs}
                  />
                ),
              },
              {
                value: "templates",
                label: `テンプレ ${p.templates.length}`,
                panel: (
                  <TemplatePanel
                    templates={p.templates}
                    skills={p.abilities}
                    plans={p.plans}
                    filter={p.templateFilter ?? TEMPLATE_FILTER_NONE}
                    onFilter={p.onTemplateFilter}
                    onOpen={p.onTemplateOpen}
                  />
                ),
              },
            ]}
          />
        </TabsScroll>
      </Stack>
      <CatalogDetail p={p} />
      {dialogs}
    </PageBody>
  );
}

/** テンプレの欄の面と、止める確かめの口（下見と本体の入れ物が同じ物を渡す） */
export type TemplateFormKeys =
  | "templateForm"
  | "templateErrors"
  | "onTemplateEdit"
  | "onTemplatePatch"
  | "onTemplateFormChange"
  | "onTemplateFile"
  | "onTemplateWrite"
  | "onTemplateFormSave"
  | "onTemplateFormClose"
  | "templateStopAsk"
  | "onTemplateStop"
  | "onTemplateStopConfirm"
  | "onTemplateStopClose";
/** 「zip を上げる」の小窓の口 */
export type UploadProps = Pick<
  OpsCatalogViewProps,
  | "upload"
  | "onUpload"
  | "onUploadPick"
  | "onUploadTags"
  | "onUploadHow"
  | "onUploadRename"
  | "onUploadSameSave"
  | "onUploadClose"
>;
