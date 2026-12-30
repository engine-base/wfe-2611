"use client";
// 台帳の 1 件 /records/:id（K-2004・下絵）。見た目だけ（口を呼ばない）。項目の並びは台帳の形から渡される（D-039）。
//   三画面の箱（features/V2/detail.tsx の Panes・D-072）：左に同じ台帳の一覧（探す欄つき・チケットの一覧と同じ表）・右に選んだ 1 件。
//     1023 以下は右の中身だけを出し、「一覧へ」で台帳へ戻る。
//   右の中身は、チケットの 1 件の詳細と同じ部品・同じ並び・同じ区画の名前：
//     頭（番号・どのグループのどの台帳か・止まっている札）→ 題 → 次の一手 → この件について（Facts：段階は色のタグ・人は丸つき・台帳の形で決めた項目がそのまま並ぶ。
//     右に「追加項目を足す」「並べ替える」）→ 本文（紙の箱）→ 子チケット・つながり（本番のチケットの詳細の部品 features/F4/links/views.tsx の LinksSection）→ この件の動き（Lanes）。
//     押す物（次の段階へ・直接編集・自分のAI に頼む）は下の端に残る。この画面だけの区画（段階の手順と進みの棒・つながっているものの行）は持たない。
//   「追加項目を足す・並べ替える」は小窓（editFields を渡すと開いた形）：つまみで並べ替える・足す。足した項目は同じ台帳の全部の件に付く（台帳の形と同じ物）。
//   「次の段階へ」は小窓（move を渡すと開いた形）：段階が動くと自分のAI が次の仕事を配る・人は外せる。
import { useState } from "react";
import type { ReactNode } from "react";
import { ArrowRight, Bot, GripVertical, Pencil, Plus, X } from "lucide-react";
import { Badge, Button, Callout, Checkbox, ColorTag, DateField } from "@/components/k";
import { Dialog, KSelect, PageBody, PageHeader, PersonName, Prose, Row } from "@/components/k";
import { TextField, TextLink, type KOption } from "@/components/k";
import { LinksSection, type LinkRow, type TicketRef } from "@/features/F4/links/views";
import { Detail, DetailSection, Facts, Lanes, Panes, Paper } from "@/features/V2/detail";
import { type StepData, type TagData } from "@/features/V2/detail";
import { HeadActs } from "@/features/V2/head-acts";
import { gripProps, type GripLive } from "@/features/F9/settings/use-grip-order";
import { Card, Item, List, Note, Stack, Steps } from "@/features/V2/parts";
import { OptionNames } from "@/features/V2/ledger-def/option-names";
import { cleanName, cleanOptions, nameError, optionsError } from "@/features/V2/ledger-def/names";
import { ListBand, ListTable, listNone, useListFilter, type ListColumn } from "@/features/V2/list-table";
import { LedgerNow, setName, type LedgerGroup, type RecordsStage } from "@/features/V2/records/ledgers";
import "@/features/V2/list-roomy.css";
import "@/features/F4/create-ticket/ticket-detail.css";

/** 台帳の形で決めた項目 1 つの値。person を渡すと人（丸つき）で出す */
export interface RecordField {
  label: string;
  value: string;
  person?: { id: string; name: string };
}
/** 左の一覧の 1 行（同じ台帳の、見える範囲の 1 件） */
export interface RecordSibling {
  id: string;
  title: string;
  stage: string;
}
/** 「次の段階へ」の小窓の中身 */
export interface RecordMove {
  to: string;
  dateLabel: string;
  date: string;
  amountLabel: string;
  amount: string;
  /** 自分のAI の名前（高本のAI） */
  ai: string;
  /** 段階が動いたら配るもの（外せる）。空なら箱を出さない */
  dispatch: readonly { id: string; title: string; note: string }[];
  /** ここから下は本物の入れ物が渡す（渡さなければ下絵の形のまま） */
  /** 日付をそのまま打てる欄にする（値は YYYY-MM-DD） */
  plainDate?: boolean;
  /** 金額の欄を出さない（金額の役の印の無い台帳） */
  noAmount?: boolean;
  /** 口の答えを待つ間（押す物は押せない形） */
  busy?: boolean;
  /** 小窓の中の赤い箱（口の断り） */
  error?: string;
  /** 金額の欄の下の文 */
  amountError?: string;
}
/** 「…にする」を押した時に小窓が渡す値 */
export interface RecordMoveValues {
  date: string | null;
  amount: string;
  /** 外さなかった配るものの id */
  dispatchIds: string[];
}
/** 「追加項目を足す・並べ替える」の小窓の中身（台帳の形の項目の並び） */
export interface RecordFieldsEdit {
  defs: readonly { id: string; name: string; type: string; required: boolean }[];
  /** 足す項目の種類の選び肢 */
  types: readonly string[];
  /** 台帳の形の画面（段階も変える時の行き先） */
  ledgerDefHref: string;
  /** ここから下は本物の入れ物が渡す（渡さなければ下絵の形のまま） */
  busy?: boolean;
  /** 小窓の中の赤い箱（口の断り） */
  error?: string;
  /** つまみの動き（つかむ・動かす・落とす） */
  grip?: GripLive;
  /** 選ぶ物を入れる種類の字（types の中の物）と、名前・選ぶ物の上限（K-2064） */
  optionTypes?: readonly string[];
  limits?: { name: number; options: number; optionChars: number };
}

export interface RecordDetailViewProps {
  /** いま開いている 1 件の id（左の一覧の、開いている行） */
  id: string;
  /** この件の番号（頭の札） */
  number: string;
  title: string;
  ledgerName: string;
  /** この台帳を持つグループ（部署）。無ければ会社の全部で使う台帳 */
  group?: LedgerGroup;
  /** 台帳の形の段階の並び（名前と色） */
  stages: readonly RecordsStage[];
  stage: string;
  /** いまの段階に入った日などの補足（頭の札） */
  stageNote?: string;
  /** 7 日以上止まっている */
  stuck?: boolean;
  /** 次に何をするか（題名のすぐ下の 1 行） */
  ask?: string;
  fields: readonly RecordField[];
  /** 本文（経緯・先方の要望など。チケットの本文と同じ場所）。無ければ区画を出さない */
  body?: string;
  /** この件から作った子チケット（人の分・承認待ち） */
  childTickets?: readonly TicketRef[];
  /** つながっているチケット */
  links?: readonly LinkRow[];
  /** 記録（監査の記録）への入口 */
  audit?: { label: string; href: string };
  /** この件の動き（いつ・誰が・何を）。無ければ出さない */
  log?: readonly StepData[];
  /** いま誰の番か（この件の動きの右の札） */
  now?: string;
  /** 左の一覧（同じ台帳の、見える範囲の件） */
  siblings: readonly RecordSibling[];
  /** 次の段階（最後の段階なら渡さない） */
  nextStage?: string;
  /** 段階を動かす・直接編集・追加項目を足す・自分のAI に頼む を出す */
  canEdit: boolean;
  /** 「追加項目を足す」「並べ替える」を出す（台帳の形を変えられる人）。渡さなければ canEdit と同じ */
  canEditFields?: boolean;
  /** 子チケット・つながりの区画の押す物（渡さなければ描くだけ） */
  linkActs?: { onAddChild: () => void; onAddLink: () => void; onUnlink: (id: string) => void };
  /** 頁の下に足す小窓（つながりを足す・外す確かめ。入れ物が持つ） */
  extra?: ReactNode;
  /** 自分のAI の名前（頼む先のリンクに出す） */
  ai?: string;
  /** 閲覧のみの人に出す説明 */
  readOnly?: { note: string };
  aiStopped?: boolean;
  /** 渡すと「次の段階へ」の小窓が開いた形 */
  move?: RecordMove;
  /** 渡すと「追加項目を足す・並べ替える」の小窓が開いた形 */
  editFields?: RecordFieldsEdit;
  /** 今日（日付の欄の基準） */
  today: string;
  /** 左の一覧の行の行き先（無ければ本体の道 /records/<id>） */
  siblingHref?: (id: string) => string;
  /** 狭い幅の「一覧へ」の行き先（無ければ本体の道 /records） */
  backHref?: string;
  /** 押した時の口（下絵の入れ物 flow.tsx が渡す。渡さなければ描くだけ） */
  acts?: RecordDetailActs;
}
export interface RecordDetailActs {
  /** 「次の段階へ」を押した・小窓のやめる（×・Esc）・「…にする」 */
  onMoveOpen: () => void;
  onMoveClose: () => void;
  onMoveDone: (values: RecordMoveValues) => void;
  /** 「直接編集」を押した（小窓は入れ物が extra で持つ・K-2064） */
  onEditOpen: () => void;
  /** 「追加項目を足す」「並べ替える」を押した・小窓のやめる（×・Esc）・「決める」 */
  onFieldsOpen: () => void;
  onFieldsClose: () => void;
  onFieldsDone: () => void;
  /** 小窓の中の「足す」（名前と種類。選ぶ物を入れる種類なら選ぶ物も）・行の × */
  onFieldAdd: (name: string, type: string, options: readonly string[] | null) => void;
  onFieldRemove: (id: string) => void;
}

const siblingCols = (hrefOf: (id: string) => string): readonly ListColumn<RecordSibling>[] => [
  {
    key: "title",
    header: "題",
    cell: (r) => (
      <a className="k-list-link" href={hrefOf(r.id)}>
        {r.title}
      </a>
    ),
  },
  { key: "stage", header: "段階", dim: true, cell: (r) => r.stage },
];

function MoveDialog({ p, move }: { p: RecordDetailViewProps; move: RecordMove }) {
  const [date, setDate] = useState<string | null>(move.date);
  const [amount, setAmount] = useState(move.amount);
  const [off, setOff] = useState<readonly string[]>([]);
  const busy = move.busy === true;
  const done = (): void =>
    p.acts?.onMoveDone({ date, amount, dispatchIds: move.dispatch.map((d) => d.id).filter((id) => !off.includes(id)) });
  return (
    <Dialog
      open
      onOpenChange={(o) => {
        if (!o) p.acts?.onMoveClose();
      }}
      size="connect"
      title="次の段階へ"
      subtitle={`${p.stage} → ${move.to}`}
      target={p.title}
      actions={
        <>
          <Button variant="outlined" disabled={busy} onClick={p.acts?.onMoveClose}>
            やめる
          </Button>
          <Button disabled={busy} onClick={done}>{`${move.to}にする`}</Button>
        </>
      }
    >
      <Stack>
        <Steps items={p.stages.map((s) => s.name)} now={p.stages.findIndex((s) => s.name === move.to)} />
        {move.error ? <Callout tone="danger">{move.error}</Callout> : null}
        {move.plainDate ? (
          <TextField
            label={move.dateLabel}
            name="moved_on"
            type="date"
            value={date ?? ""}
            onChange={(e) => setDate(e.target.value || null)}
          />
        ) : (
          <DateField label={move.dateLabel} name="moved_on" value={date} today={p.today} onChange={setDate} />
        )}
        {move.noAmount ? null : (
          <TextField
            label={move.amountLabel}
            name="amount"
            value={amount}
            onChange={(e) => setAmount(e.target.value)}
            inputMode="numeric"
            {...(move.amountError ? { error: move.amountError } : {})}
          />
        )}
        {move.dispatch.length > 0 ? (
          <div role="group" aria-label={`${move.to}にすると、${move.ai}が配るもの`}>
            <Card
              tone="ai"
              title={
                <>
                  <Bot size={16} aria-hidden="true" /> {`${move.to}にすると、${move.ai}が配るもの`}
                </>
              }
            >
              <Note>止めたいものは外せます。</Note>
              {move.dispatch.map((d) => (
                <Checkbox
                  key={d.id}
                  name={`dispatch-${d.id}`}
                  checked={!off.includes(d.id)}
                  onChange={(e) => setOff(e.target.checked ? off.filter((x) => x !== d.id) : [...off, d.id])}
                  description={d.note}
                >
                  {d.title}
                </Checkbox>
              ))}
            </Card>
          </div>
        ) : null}
      </Stack>
    </Dialog>
  );
}

/** 「追加項目を足す・並べ替える」の小窓：台帳の形の項目を 1 行ずつ（つまみ・名前と種類・必須か消す）→ 足す欄 */
function FieldsDialog({ p, edit }: { p: RecordDetailViewProps; edit: RecordFieldsEdit }) {
  const types: KOption[] = edit.types.map((t) => ({ value: t, label: t, look: { kind: "plain", name: t } }));
  // 足す欄に書きかけの名前と種類（「足す」を押すと上の並びに入り、欄は空に戻る）
  const [name, setFieldName] = useState("");
  const [type, setType] = useState<string | null>(edit.types[0] ?? null);
  const [options, setOptions] = useState<readonly string[]>([""]);
  const [errors, setErrors] = useState<{ name?: string | undefined; options?: string | undefined }>({});
  const picks = type !== null && (edit.optionTypes ?? []).includes(type);
  const max = edit.limits ?? { name: Infinity, options: Infinity, optionChars: Infinity };
  const add = (): void => {
    if (!type) return;
    const bad = {
      name: nameError(
        name,
        edit.defs.map((d) => d.name),
        max.name,
        "項目の名前",
      ),
      options: picks ? optionsError(options, max.options, max.optionChars) : undefined,
    };
    setErrors(bad);
    if (bad.name || bad.options) return;
    p.acts?.onFieldAdd(cleanName(name), type, picks ? cleanOptions(options) : null);
    setFieldName("");
    setOptions([""]);
  };
  return (
    <Dialog
      open
      onOpenChange={(o) => {
        if (!o) p.acts?.onFieldsClose();
      }}
      title="追加項目を足す・並べ替える"
      subtitle={`${setName(p.group)}の台帳「${p.ledgerName}」の項目`}
      target={p.title}
      actions={
        <>
          <Button variant="outlined" disabled={edit.busy === true} onClick={p.acts?.onFieldsClose}>
            やめる
          </Button>
          <Button disabled={edit.busy === true} onClick={p.acts?.onFieldsDone}>
            決める
          </Button>
        </>
      }
    >
      <Stack>
        {edit.error ? <Callout tone="danger">{edit.error}</Callout> : null}
        <List label="項目の並び">
          {edit.defs.map((f) => (
            <Item
              key={f.id}
              lead={
                <Button
                  variant="ghost"
                  size="sm"
                  aria-label={`追加項目「${f.name}」をつかんで並べ替える`}
                  icon={<GripVertical size={16} />}
                  {...gripProps({ id: f.id }, edit.grip)}
                />
              }
              title={f.name}
              note={f.type}
              side={
                f.required ? (
                  <Badge>必須</Badge>
                ) : (
                  <Button
                    variant="ghost"
                    size="sm"
                    aria-label={`追加項目「${f.name}」を消す`}
                    icon={<X size={16} />}
                    onClick={() => p.acts?.onFieldRemove(f.id)}
                  />
                )
              }
            />
          ))}
        </List>
        <Card title="追加項目を足す">
          <TextField
            label="項目の名前"
            name="field-name"
            placeholder="例：次の連絡日"
            value={name}
            error={errors.name}
            onChange={(e) => setFieldName(e.target.value)}
          />
          <KSelect label="種類" name="field-type" options={types} value={type} onChange={setType} />
          {picks ? <OptionNames options={options} error={errors.options} onChange={setOptions} /> : null}
          <Row>
            <Button variant="outlined" size="sm" icon={<Plus size={16} />} onClick={add}>
              足す
            </Button>
          </Row>
        </Card>
        <Note>
          {`ここで足した項目・変えた並びは、${setName(p.group)}の台帳「${p.ledgerName}」の全部の件に付きます。ほかのグループの台帳は変わりません。`}
          <TextLink href={edit.ledgerDefHref}>台帳の形で段階も変える</TextLink>
        </Note>
      </Stack>
    </Dialog>
  );
}

/** 選んだ 1 件の中身：チケットの 1 件の詳細と同じ部品・同じ並び。押す物は下の端に残る */
export function RecordDetail({ p }: { p: RecordDetailViewProps }) {
  const stage = p.stages.find((s) => s.name === p.stage);
  const tags: readonly TagData[] = [
    { label: p.number, tone: "neutral" },
    { label: `${setName(p.group)} › ${p.ledgerName}`, tone: "neutral" },
    ...(p.stageNote ? [{ label: p.stageNote, tone: p.stuck ? ("danger" as const) : ("progress" as const) }] : []),
    ...(p.readOnly ? [{ label: "閲覧のみ", tone: "neutral" as const }] : []),
  ];
  const acts = p.canEdit ? (
    <Row>
      {p.nextStage ? (
        <Button icon={<ArrowRight size={16} />} onClick={p.acts?.onMoveOpen}>
          {`次の段階へ（${p.nextStage}）`}
        </Button>
      ) : null}
      <Button variant="outlined" icon={<Pencil size={16} />} onClick={p.acts?.onEditOpen}>
        直接編集
      </Button>
      {p.ai ? <TextLink href="/ai/talk">{`${p.ai}に頼む`}</TextLink> : null}
    </Row>
  ) : null;
  const facts = [
    { k: "段階", v: <ColorTag color={stage?.color ?? "gray"}>{p.stage}</ColorTag> },
    ...p.fields.map((f) => ({
      k: f.label,
      v: f.person ? <PersonName id={f.person.id} name={f.person.name} /> : f.value,
    })),
  ];
  return (
    <Detail tags={tags} title={p.title} hideTitle {...(p.ask ? { ask: p.ask } : {})} {...(acts ? { acts } : {})}>
      <DetailSection
        title="この件について"
        acts={
          (p.canEditFields ?? p.canEdit) ? (
            <Row>
              <Button variant="outlined" size="sm" icon={<Plus size={16} />} onClick={p.acts?.onFieldsOpen}>
                追加項目を足す
              </Button>
              <Button variant="ghost" size="sm" icon={<GripVertical size={16} />} onClick={p.acts?.onFieldsOpen}>
                並べ替える
              </Button>
            </Row>
          ) : null
        }
      >
        <Facts items={facts} />
        {p.readOnly ? <Note>{p.readOnly.note}</Note> : null}
        {p.canEdit ? (
          <Note>
            項目は台帳の形で決めた並びです。直接編集はすぐ反映されます（承認は挟みません）。提案から承認になるのは、AI
            が値を変える時だけです。
          </Note>
        ) : null}
      </DetailSection>
      {p.body ? (
        <DetailSection title="本文">
          <Paper>
            <Prose>{p.body}</Prose>
          </Paper>
        </DetailSection>
      ) : null}
      {p.childTickets || p.links ? (
        <LinksSection
          childTickets={p.childTickets ?? []}
          links={p.links ?? []}
          {...(p.canEdit ? {} : { readOnly: true })}
          onAddChild={p.linkActs?.onAddChild}
          onAddLink={p.linkActs?.onAddLink}
          onUnlink={p.linkActs?.onUnlink}
        />
      ) : null}
      {p.log && p.log.length > 0 ? (
        <DetailSection
          title="この件の動き"
          acts={
            <Row>
              {p.now ? <Badge tone="progress">{`いま：${p.now}`}</Badge> : null}
              {p.audit ? <TextLink href={p.audit.href}>{p.audit.label}</TextLink> : null}
            </Row>
          }
        >
          <Lanes label="この件の動き" log={p.log} />
        </DetailSection>
      ) : null}
    </Detail>
  );
}

export function RecordDetailView(p: RecordDetailViewProps) {
  const { shown, band } = useListFilter(p.siblings, {
    search: { label: `${p.ledgerName}を探す`, text: (r) => `${r.title} ${r.stage}` },
  });
  return (
    <PageBody labelledBy="record-detail-title" fixed>
      <PageHeader
        id="record-detail-title"
        // 題は開いた 1 件の名前（パンくず「台帳 › 1 件の名前」の終わりと同じ。本体のチケットの詳細の頁と同じ形）。左のメニューは「台帳」
        title={p.title}
        sub={
          p.canEdit
            ? `${p.ledgerName}の 1 件：段階を進め、項目と本文を直し、つながっている仕事を追う所です`
            : `${p.ledgerName}の 1 件：渡された範囲の段階と次の予定を見る所です`
        }
        actions={
          <HeadActs>
            <LedgerNow group={p.group} name={p.ledgerName} />
          </HeadActs>
        }
      />
      <Panes
        {...(p.aiStopped
          ? {
              top: (
                <Callout tone="warn" title="AI は止まっています">
                  中身を見る・直す・段階を動かすのはそのままできます。段階が動いた後に次の仕事を配る所だけ止まっています。運営が直しています。
                </Callout>
              ),
            }
          : {})}
        label={p.ledgerName}
        mview="detail"
        back={p.backHref ?? "/records"}
        head={<ListBand searchLabel={`${p.ledgerName}を探す`} band={band} />}
        list={
          <ListTable
            className="k-v2lt-roomy"
            label={`${p.ledgerName}の一覧`}
            columns={siblingCols(p.siblingHref ?? ((id) => `/records/${id}`))}
            rows={shown}
            rowKey={(r) => r.id}
            openKey={p.id}
            none={listNone(band.narrowed)}
          />
        }
        detail={<RecordDetail p={p} />}
      />
      {p.move ? <MoveDialog p={p} move={p.move} /> : null}
      {p.editFields ? <FieldsDialog p={p} edit={p.editFields} /> : null}
      {p.extra}
    </PageBody>
  );
}
