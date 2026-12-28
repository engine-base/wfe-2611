"use client";
// 運営：AI の動かし方と使用量 /ops/llm（K-2012・D-083.5・D-083.6）。見た目だけ（値は props・口は呼ばない）。キーの中身は出さない
//   表は 3 つとも、今の運営の画面と同じ表（絞り込みの札・探す欄・幅で出し分ける表＝features/V2/ops-list.tsx の OpsList）。
//   上限に対する使用量は進みの棒（features/V2/parts.tsx の Meter）
//   上限（決める人 2026-12-27）：プランごとの上限は運営の「プラン」の画面（下絵 v2-ops-plans）で決め、この画面では会社ごとに個別に変えられる。
//   費用の表の行の「上限を変える」→ 小窓（Dialog と TextField）→ 決める。個別に変えた会社には札「個別」。小窓の「プランの値に戻す」で外れる。
//   記録（決める人 2026-12-27）：上限を変えた・プランの値に戻した事は、誰が・いつ・いくつからいくつに、を運営の記録に 1 行残す。
//   小窓の下に、その会社の上限の変更の履歴（本体の運営の記録の並び＝features/F12/ops/ops-parts.tsx の Feed）と、運営の記録への行き先。
//   理由（決める人 2026-12-27）：小窓の「月の上限（万）」の下に理由の欄（必須）。空の間は「決める」「プランの値に戻す」を押せず、欄の下に訳の字。
//   欄は本体の運営の保存の確かめ（features/F12/ops-plan-mcp/plan-mcp-views.tsx）と同じ部品（features/F12/ops/reason-field.tsx の ReasonField：ラベル「理由」・「必須 ・ 記録に残る」・空の時「理由を書いてください」）。
//   書いた理由は、小窓の履歴の行の下（理由：…）と、運営の記録の理由の列にそのまま出る。
//   本人確認（決める人 2026-12-27「パスキーかログインとかで確認を取るような形にしたいね、運営側だから」）：小窓の「決める」「プランの値に戻す」の後、
//   反映の前に、本体の本人確認の取り直しの小窓を出す。小窓は外から渡される（confirm-slot.tsx：本体は本人確認の部品・下絵は描き手が運営の人の形＝パスキーの見た目を渡す）。
//   確かめられたら反映して記録に残る・やめたら何も変わらず元の小窓に戻る・失敗は小窓の中に本体の誤りの文。下絵なので実際の認証はしない。
//   個別の値と小窓の開け閉めは入れ物（flow.tsx）が持つ。ここは渡された値を描き、押されたら口を呼ぶだけ
import { Ban, Check, RotateCcw, SlidersHorizontal } from "lucide-react";
import type { ReactNode } from "react";
import { Badge, Button, Callout, Dialog, Empty, LoadingBody, PageBody } from "@/components/k";
import { PageHeader, Section, TextField } from "@/components/k";
import { Feed, OpsLink, type FeedItem } from "@/features/F12/ops/ops-parts";
import { ReasonField, isReasonEmpty } from "@/features/F12/ops/reason-field";
import { type RespColumn } from "@/features/F12/shared/resp-table";
import { OpsList, type OpsFilter } from "@/features/V2/ops-list";
import { LimitConfirmSlot } from "@/features/V2/ops-llm/confirm-slot";
import { Inline, Meter, Note, Stack } from "@/features/V2/parts";
import { mockHref } from "@/features/V2/soon";

/** 運営のキーの許可：allowed＝許可した／requested＝会社から申請が来ている／unneeded＝運営のキーを使わない動かし方 */
export type PermitStatus = "allowed" | "requested" | "unneeded";

export interface PermitRow {
  id: string;
  company: string;
  plan: string;
  /** いつもの動かし方 */
  route: string;
  /** PC が閉じているときの動かし方 */
  routeClosed: string;
  status: PermitStatus;
  /** 許可した日（allowed のとき） */
  since?: string;
  /** 今月の使用量（上限に対する進み）。運営のキーを使っていなければ null */
  usage: UsageMeter | null;
  /** 上限が無い会社の今月の使用量の字（例「3 万（上限なし）」）。棒は出さない */
  unlimited?: string;
}
/** 上限に対する使用量（万トークン相当）。text は棒の右に出す字（例「62 / 100 万」） */
export interface UsageMeter {
  used: number;
  limit: number;
  text: string;
  /** この会社だけ個別に変えた上限か（真なら札「個別」） */
  custom?: boolean;
  /** プランの知らせる %（この % から棒を黄にする）。null・無しは黄にしない */
  warnPercent?: number | null;
}
/** プランごとの上限（運営の プラン の画面 から来る）。limit は万 */
export interface PlanLimit {
  key: string;
  name: string;
  limit: number;
}
/** 上限の変更の履歴の 1 行（本体の運営の記録の並びの 1 行と同じ形：いつ・誰が・何をした） */
export type LimitHistoryItem = FeedItem;
/** 「上限を変える」の小窓の中身（開いていなければ null を渡す） */
export interface LimitEdit {
  companyId: string;
  company: string;
  /** その会社のプランの名前と、プランの上限（万） */
  planName: string;
  planLimit: number;
  /** 入れている字 */
  value: string;
  /** 入れた字が数でない時の文（無ければ null） */
  error: string | null;
  /** 書いている理由（必須。空の間は「決める」「プランの値に戻す」を押せない） */
  reason: string;
  /** いま個別に変えてある会社か（真なら「プランの値に戻す」を出す） */
  custom: boolean;
  /** この会社の上限の変更の履歴（新しい順） */
  history: readonly LimitHistoryItem[];
  /** 送っている間（真なら 3 つのボタンは押せず、欄は読むだけ・Enter でも決めない） */
  busy?: boolean;
  /** 保存できなかった時の文（在れば小窓の中に出す） */
  saveError?: string | null;
}
/** 反映の前の本人確認の小窓の中身（開いていなければ null を渡す） */
export interface LimitConfirm {
  /** 何の前の確かめか（例「上限を変える前に、本人か確かめます」） */
  reason: string;
  /** 確かめられなかった時の文（無ければ null） */
  error: string | null;
}
export interface ProviderUsageRow {
  provider: string;
  companies: number;
  /** トークン相当（万） */
  tokens: string;
  cost: string;
}
export interface CostRow {
  id: string;
  company: string;
  /** 上限に対する使用（棒）。text は「62 万 / 100 万」 */
  usage: UsageMeter;
  /** 今月の上限に届いて止まっているか（偽なら上限内） */
  stopped: boolean;
}
export interface StoppedNotice {
  companyId: string;
  company: string;
  /** 会社側で先に伝えた自分のAIの名前（例「高本AI」）。居なければ null（その 1 文を出さない） */
  toldBy: string | null;
}
export interface OpsLlmViewProps {
  /** 答えを待つ間（題は出したまま、下を棒にする・K-2038） */
  loading?: boolean;
  permits: readonly PermitRow[];
  usage: readonly ProviderUsageRow[];
  costs: readonly CostRow[];
  /** 今月、上限に届いて止まっている会社（無ければ空） */
  stopped: readonly StoppedNotice[];
  /** プランごとの上限（運営の プラン の画面 から来る） */
  planLimits: readonly PlanLimit[];
  /** 開いている「上限を変える」の小窓（無ければ null） */
  limitEdit?: LimitEdit | null | undefined;
  /** 開いている本人確認の小窓（無ければ null）。開いている間は「上限を変える」の小窓を出さない */
  limitConfirm?: LimitConfirm | null | undefined;
  /** 本人確認の小窓の「パスキーで確かめる」を押したとき */
  onLimitConfirm?: (() => void) | undefined;
  /** 本人確認の小窓をやめたとき（やめる・×・Esc） */
  onLimitConfirmCancel?: (() => void) | undefined;
  /** 上限を変えた記録を、この端末の下見の置き場に書けなかった（運営の記録の頁には出ない） */
  logUnsaved?: boolean | undefined;
  /** 行の「上限を変える」を押したとき（会社の id） */
  onLimitOpen?: ((companyId: string) => void) | undefined;
  onLimitInput?: ((value: string) => void) | undefined;
  /** 小窓の理由の欄に書いたとき */
  onLimitReason?: ((value: string) => void) | undefined;
  onLimitSave?: (() => void) | undefined;
  /** 小窓の「プランの値に戻す」を押したとき */
  onLimitReset?: (() => void) | undefined;
  onLimitClose?: (() => void) | undefined;
  /** 変えられる運営の人か（既定は真）。偽なら「上限を変える」「許可する」「止める」は押せない形で出し、押しても何も呼ばない */
  canEdit?: boolean | undefined;
  /** 行の「許可する」（true）・「止める」（false）を押したとき（会社の id） */
  onPermit?: ((companyId: string, allowed: boolean) => void) | undefined;
  /** 許可の口の答えを待っている会社の id（その行のボタンを押せなくする） */
  permitBusy?: string | null | undefined;
  /** 「プラン」の行き先（既定は下絵の入口） */
  plansHref?: string | undefined;
  /** 小窓の「運営の記録」の行き先（既定は下絵の入口） */
  auditHref?: string | undefined;
  /** 頁の頭の下に出す知らせ */
  notice?: ReactNode;
}

/** 変えられない運営の人に出す、押せない形のボタンの訳 */
export const READONLY_TITLE = "変えられるのは、お金を扱える運営の人だけです";
/** 押せない形（変えられない運営の人）。Tab は止まるが、押しても何も呼ばない */
const locked = (canEdit: boolean) => (canEdit ? {} : { "aria-disabled": true, title: READONLY_TITLE });

function PermitBadge({ row }: { row: PermitRow }) {
  if (row.status === "allowed") return <Badge tone="success">{row.since ? `許可・${row.since}` : "許可"}</Badge>;
  if (row.status === "requested") return <Badge tone="warning">申請あり</Badge>;
  return <Badge>不要</Badge>;
}

/** 上限に対する使用量の棒。上限に届いたら赤・プランの知らせる % から黄（% が無ければ黄にしない）。個別に変えた上限には札「個別」 */
function UsageBar({ usage }: { usage: UsageMeter }) {
  const warn = typeof usage.warnPercent === "number" && usage.used >= (usage.limit * usage.warnPercent) / 100;
  const tone = usage.used >= usage.limit ? "danger" : warn ? "warning" : undefined;
  const text = usage.custom ? (
    <Inline>
      {usage.text}
      <Badge tone="progress">個別</Badge>
    </Inline>
  ) : (
    usage.text
  );
  return <Meter label="上限に対して" value={usage.used} max={usage.limit} text={text} {...(tone ? { tone } : {})} />;
}

/** 許可の表の列。onPermit＝行の「許可する」「止める」を押したとき */
function permitColumns(
  canEdit: boolean,
  busy: string | null | undefined,
  onPermit: ((companyId: string, allowed: boolean) => void) | undefined,
): RespColumn<PermitRow>[] {
  const press = (id: string, allowed: boolean) => {
    if (canEdit) onPermit?.(id, allowed);
  };
  return [
    {
      key: "company",
      header: "会社",
      card: "title",
      cell: (r) => <OpsLink href={`/ops/tenants/${r.id}`}>{r.company}</OpsLink>,
    },
    { key: "plan", header: "プラン", nowrap: true, cell: (r) => r.plan },
    { key: "route", header: "いつもの動かし方", cell: (r) => r.route },
    { key: "routeClosed", header: "PC が閉じているとき", cell: (r) => r.routeClosed },
    { key: "status", header: "許可", nowrap: true, cell: (r) => <PermitBadge row={r} /> },
    {
      key: "usage",
      header: "今月の使用量",
      cell: (r) => (r.usage ? <UsageBar usage={r.usage} /> : (r.unlimited ?? "—")),
    },
    {
      key: "act",
      header: "操作",
      card: "action",
      cell: (r) => {
        if (r.status === "requested")
          return (
            <Button
              size="sm"
              icon={<Check size={14} />}
              aria-label={`${r.company} に運営のキーを許可する`}
              disabled={busy === r.id}
              onClick={() => press(r.id, true)}
              {...locked(canEdit)}
            >
              許可する
            </Button>
          );
        if (r.status === "allowed")
          return (
            <Button
              variant="outlined"
              size="sm"
              icon={<Ban size={14} />}
              aria-label={`${r.company} の許可を止める`}
              disabled={busy === r.id}
              onClick={() => press(r.id, false)}
              {...locked(canEdit)}
            >
              止める
            </Button>
          );
        return "—";
      },
    },
  ];
}

const USAGE_COLUMNS: RespColumn<ProviderUsageRow>[] = [
  { key: "provider", header: "提供者", card: "title", cell: (r) => r.provider },
  { key: "companies", header: "会社数", num: true, cell: (r) => r.companies },
  { key: "tokens", header: "トークン相当（万）", num: true, cell: (r) => r.tokens },
  { key: "cost", header: "費用（概算）", num: true, cell: (r) => r.cost },
];

/** 費用の表の列。onLimitOpen＝行の「上限を変える」を押したとき（小窓を開く） */
function costColumns(canEdit: boolean, onLimitOpen: ((companyId: string) => void) | undefined): RespColumn<CostRow>[] {
  return [
    {
      key: "company",
      header: "会社",
      card: "title",
      cell: (r) => <OpsLink href={`/ops/tenants/${r.id}`}>{r.company}</OpsLink>,
    },
    { key: "usage", header: "使用 / 上限", cell: (r) => <UsageBar usage={r.usage} /> },
    {
      key: "state",
      header: "状態",
      nowrap: true,
      cell: (r) => (r.stopped ? <Badge tone="danger">上限に届いて停止中</Badge> : <Badge tone="success">上限内</Badge>),
    },
    {
      key: "act",
      header: "操作",
      card: "action",
      cell: (r) => (
        <Button
          variant="outlined"
          size="sm"
          icon={<SlidersHorizontal size={14} />}
          aria-label={`${r.company} の上限を変える`}
          onClick={() => {
            if (canEdit) onLimitOpen?.(r.id);
          }}
          {...locked(canEdit)}
        >
          上限を変える
        </Button>
      ),
    },
  ];
}

/** 「上限を変える」の小窓：数字と理由を入れて決める。個別に変えてある会社は「プランの値に戻す」も押せる。理由が空の間はどちらも押せない */
function LimitDialog({
  edit,
  onInput,
  onReason,
  onSave,
  onReset,
  onClose,
  auditHref,
}: {
  edit: LimitEdit;
  auditHref: string;
  onInput: ((value: string) => void) | undefined;
  onReason: ((value: string) => void) | undefined;
  onSave: (() => void) | undefined;
  onReset: (() => void) | undefined;
  onClose: (() => void) | undefined;
}) {
  const empty = isReasonEmpty(edit.reason);
  const busy = edit.busy === true;
  return (
    <Dialog
      open
      title="上限を変える"
      subtitle="この会社だけの上限です。プランの上限は変わりません"
      target={edit.company}
      onOpenChange={(o) => {
        if (!o && !busy) onClose?.();
      }}
      actions={
        <>
          <Button variant="outlined" disabled={busy} onClick={() => onClose?.()}>
            やめる
          </Button>
          {edit.custom ? (
            <Button
              variant="outlined"
              icon={<RotateCcw size={14} />}
              disabled={empty || busy}
              onClick={() => onReset?.()}
            >
              プランの値に戻す
            </Button>
          ) : null}
          <Button disabled={empty || busy} onClick={() => onSave?.()}>
            決める
          </Button>
        </>
      }
    >
      <Stack>
        {edit.saveError ? <Callout tone="danger">{edit.saveError}</Callout> : null}
        <TextField
          label="月の上限（万）"
          name="limit"
          required
          inputMode="numeric"
          value={edit.value}
          readOnly={busy}
          error={edit.error}
          description={`プランの値：${edit.planName} ${edit.planLimit} 万${edit.custom ? "（いまは個別の値）" : ""}`}
          onChange={(e) => onInput?.(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.nativeEvent.isComposing && !busy && !empty) onSave?.();
          }}
        />
        <ReasonField value={edit.reason} onValue={busy ? undefined : onReason} readOnly={busy} />
        <Note>
          決めると、本人か確かめた後に、この画面の上限と状態が替わり、誰が・いつ・いくつからいくつに変えたかと理由が{" "}
          <OpsLink href={auditHref}>運営の記録</OpsLink> に残ります。
        </Note>
        <Section title="この会社の上限の変更の履歴">
          {edit.history.length > 0 ? (
            <Feed label={`${edit.company} の上限の変更の履歴`} items={edit.history} />
          ) : (
            <Note>まだ変更はありません。プランの値のままです。</Note>
          )}
        </Section>
      </Stack>
    </Dialog>
  );
}

const PERMIT_FILTERS: readonly OpsFilter<PermitRow>[] = [
  { key: "requested", label: "申請あり", test: (r) => r.status === "requested" },
  { key: "allowed", label: "許可", test: (r) => r.status === "allowed" },
  { key: "unneeded", label: "不要", test: (r) => r.status === "unneeded" },
];

const COST_FILTERS: readonly OpsFilter<CostRow>[] = [
  { key: "stopped", label: "上限に届いた", test: (r) => r.stopped },
  { key: "within", label: "上限内", test: (r) => !r.stopped },
];

export function OpsLlmView(p: OpsLlmViewProps) {
  const requested = p.permits.filter((r) => r.status === "requested").length;
  const canEdit = p.canEdit ?? true;
  const head = (
    <PageHeader
      id="ops-llm-title"
      title="AI の動かし方と使用量"
      sub="運営のキーで動かしてよい会社を許可し、提供者 3 社の使用量と費用を見る所です。キーの中身と会社の会話の中身は見ません。"
    />
  );
  if (p.loading)
    return (
      <PageBody labelledBy="ops-llm-title">
        {head}
        <LoadingBody shape="table" />
      </PageBody>
    );
  return (
    <PageBody labelledBy="ops-llm-title">
      {head}
      {p.notice}
      {p.logUnsaved ? (
        <Callout tone="warn" title="運営の記録の頁に出せませんでした">
          上限は変わりましたが、この端末の下見の置き場に書けませんでした。変更の履歴は、この頁の「上限を変える」の小窓で見られます。
        </Callout>
      ) : null}
      {p.stopped.map((m) => (
        <Callout key={m.companyId} tone="warn" title="上限に届いて止まっている会社があります">
          {m.company}が今月の上限に届きました。運営のキーの AI は止まっています。
          {m.toldBy === null ? "" : `会社側では${m.toldBy}が先に伝えています。`}{" "}
          <OpsLink href={`/ops/tenants/${m.companyId}`}>会社の詳細を開く</OpsLink>
        </Callout>
      ))}
      <Section title={requested > 0 ? `運営のキーの許可（申請 ${requested}）` : "運営のキーの許可"}>
        {p.permits.length === 0 ? (
          <Empty title="まだ会社がありません">
            会社が「AI の動かし方」で運営のキーを選ぶと、ここに申請が出ます。許可した会社だけが運営のキーで動けます。
          </Empty>
        ) : (
          <OpsList
            stack="wide"
            caption="会社ごとの運営のキーの許可"
            name="permits"
            columns={permitColumns(canEdit, p.permitBusy, p.onPermit)}
            rows={p.permits}
            rowKey={(r) => r.id}
            filters={PERMIT_FILTERS}
            filtersLabel="許可"
            find="会社・プラン・動かし方で探す"
            text={(r) => `${r.company} ${r.plan} ${r.route} ${r.routeClosed}`}
            foot={
              <Note>
                許可した会社だけが運営のキーで動けます。止めると、次の仕事からその会社は運営のキーを使えません（本人の
                PC と自分のキーの動かし方はそのまま動きます）。
              </Note>
            }
          />
        )}
      </Section>
      <Section title="使用量（提供者 3 社・今月）">
        {p.usage.length === 0 ? (
          <Note>今月はまだ運営のキーの使用がありません。</Note>
        ) : (
          <OpsList
            caption="提供者ごとの今月の使用量"
            name="usage"
            columns={USAGE_COLUMNS}
            rows={p.usage}
            rowKey={(r) => r.provider}
            find="提供者で探す"
            text={(r) => r.provider}
          />
        )}
      </Section>
      <Section title="費用">
        {p.costs.length === 0 ? (
          <Note>
            {p.permits.some((r) => r.unlimited)
              ? "上限を決めた会社がまだありません。上限なしの会社は、どれだけ使っても止まりません。"
              : "運営のキーを許可した会社がまだありません。"}
          </Note>
        ) : (
          <OpsList
            caption="会社ごとの使用量と上限"
            name="costs"
            columns={costColumns(canEdit, p.onLimitOpen)}
            rows={p.costs}
            rowKey={(r) => r.id}
            filters={COST_FILTERS}
            filtersLabel="状態"
            find="会社で探す"
            text={(r) => r.company}
            foot={
              <Note>
                上限に届いた会社は、運営のキーの AI
                が止まります。追加の請求はありません。「上限を変える」で上げるか、月が替わると、また動きます。
              </Note>
            }
          />
        )}
        <Note>
          プランの上限は <OpsLink href={p.plansHref ?? mockHref("ops-plans")}>プラン</OpsLink> で決めます
          {p.planLimits.length > 0 ? `（${p.planLimits.map((x) => `${x.name} ${x.limit} 万`).join("・")}）` : ""}
          。上限を決めていないプランの会社は、上限なしです。この画面で会社ごとに変えた上限には、札「個別」が付きます。
        </Note>
      </Section>
      {p.limitConfirm ? (
        <LimitConfirmSlot
          reason={p.limitConfirm.reason}
          error={p.limitConfirm.error}
          onCancel={() => p.onLimitConfirmCancel?.()}
          onSubmit={() => p.onLimitConfirm?.()}
        />
      ) : p.limitEdit ? (
        <LimitDialog
          edit={p.limitEdit}
          onInput={p.onLimitInput}
          onReason={p.onLimitReason}
          onSave={p.onLimitSave}
          onReset={p.onLimitReset}
          onClose={p.onLimitClose}
          auditHref={p.auditHref ?? mockHref("ops-audit")}
        />
      ) : null}
    </PageBody>
  );
}
