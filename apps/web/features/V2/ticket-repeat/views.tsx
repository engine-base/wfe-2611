"use client";
// チケット（くり返し）の見た目だけの部品（K-2007・下絵）。入力は props だけ。仮の値は sample.ts
//   決める人 2026-12-27：担当業務の画面は作らない。決まった時に回す仕事（例「毎朝 6 時に発注ナビの新着を台帳に入れる」）は、
//   くり返すチケットとしてチケットの側に置き、自分のAI がスキルで実行する（「これはチケットに対してやるもんじゃないの？」）。
//   本番のチケットの部品を土台にする（本番は変えない・足すだけ）：
//     詳細＝features/F4/doc/notion の NotionDetailPage（頭・題名・属性の並び・右のパネル）に、属性の行 PropRow を 3 つ足す（くり返し・実行・次に回る時）
//     作る小窓＝features/F4/ticket-peek の TicketPeek（中央の窓）の中に NotionTicket（作る形）。属性の行を 3 つ足す（くり返す・時刻・自分のAIに実行させるスキル）
//     一覧＝本番の表（features/F4/ticket-list の ListTable）は行に印を足す口が無いので、同じクラスの共通の表（features/V2/list-table）で同じ並びにした写し。
//       種別と状態の色の札（ColorTag）・担当者の丸（Avatar）は本番の部品
//   狭い幅（767 以下）の一覧は行ごとの箱（共通の表の決まり）
import type { MouseEvent } from "react";
import { Bot, CalendarClock, Clock, Repeat } from "lucide-react";
import { Avatar, Button, ColorTag, DateField, Empty, KSelect, PageBody, PageHeader } from "@/components/k";
import { Prose, Section, TextLink, colorOf, type KOption } from "@/components/k";
import { NotionDetailPage, NotionTicket, PropRow, type PropValues } from "@/features/F4/doc/notion/notion-parts";
import { SAMPLE_STAGES, sampleKind, sampleStage } from "@/features/F4/ticket-list/sample-masters";
import { TicketPeek } from "@/features/F4/ticket-peek/ticket-peek";
import { HeadActs } from "@/features/V2/head-acts";
import { ListTable, RowLead, RowTitle } from "@/features/V2/list-table";
import { type ListColumn, type ListGroup, type ListSearch } from "@/features/V2/list-table";
import { Item, List, Note } from "@/features/V2/parts";

/** 一覧の 1 行（チケット）。repeat が在れば、くり返すチケット */
export interface TicketRowData {
  id: string;
  number: string;
  title: string;
  /** 種別・状態の名前（色は見本のマスタから引く） */
  kind: string;
  stage: string;
  assignee: string;
  /** 期限（MM/DD） */
  due: string;
  /** くり返しの字（「毎朝 6:00」）。無ければ 1 回だけのチケット */
  repeat?: string;
  /** 自分のAI に実行させるスキルの名前 */
  skill?: string;
  /** 題名を押して開く先（下絵では状態の道） */
  href?: string;
}

/** 詳細の本文の区画 */
export interface RepeatSection {
  key: string;
  label: string;
  text: string;
}
/** これまでに回った 1 回 */
export interface RepeatRun {
  id: string;
  title: string;
  note: string;
}
export interface RepeatDetailData {
  title: string;
  /** 下絵の今日（YYYY-MM-DD・時計は読まない） */
  today: string;
  due: string;
  start: string;
  /** 属性の行「くり返し」の値（「毎朝 6:00」） */
  repeat: string;
  /** 属性の行「実行」の値（だれのAI が・どのスキルで） */
  run: string;
  /** 属性の行「次に回る時」の値 */
  next: string;
  sections: readonly RepeatSection[];
  runs: readonly RepeatRun[];
}

/** くり返す：しない／毎日／毎週／毎月 */
export type RepeatEvery = "none" | "daily" | "weekly" | "monthly";
export interface RepeatCreateData {
  title: string;
  today: string;
  due: string;
  every: RepeatEvery;
  /** 回す時刻（HH:MM） */
  time: string;
  /** 自分のAI に実行させるスキル（SKILL_OPTIONS の value。none＝実行させない） */
  skill: string;
  aiName: string;
}

export interface TicketRepeatViewProps {
  rows: readonly TicketRowData[];
  /** 「チケットを作る」の行き先（下絵では作る小窓の状態） */
  createHref: string;
  /** 最初から掛ける絞り込み（repeat＝くり返すチケットだけ） */
  only?: "repeat";
  /** 渡すと、チケットの詳細の頁を出す */
  detail?: RepeatDetailData;
  /** 渡すと、一覧の上にチケットを作る小窓を重ねる */
  create?: RepeatCreateData;
  /** 「チケットを作る」を押した時（渡すと、道を移らずに作る小窓を開く） */
  onCreate?: () => void;
  /** 作る小窓の中の口（下絵の入れ物 flow.tsx が渡す。渡さなければ描くだけ） */
  createActs?: RepeatCreateActs;
}
export interface RepeatCreateActs {
  /** 期限・くり返す・時刻・スキルの欄を変えた */
  onChange: (patch: Partial<RepeatCreateData>) => void;
  /** ×・Esc・外側 */
  onClose: () => void;
  /** 「下書きのまま閉じる」 */
  onDraft: () => void;
  /** 「作る」 */
  onSubmit: () => void;
}

const TITLE_ID = "ticket-repeat-title";
const noop = (): void => undefined;
const plain = (value: string, name: string): KOption => ({ value, label: name, look: { kind: "plain", name } });

/** 状態の既定の 7 つ（見本のマスタ・色は会社に初めから入っている色） */
const STAGE_OPTIONS: KOption[] = SAMPLE_STAGES.map((x) => ({
  value: x.key,
  label: x.name,
  look: { kind: "stage", name: x.name, color: colorOf(x) },
}));
const EVERY_KEYS: readonly RepeatEvery[] = ["none", "daily", "weekly", "monthly"];
export const EVERY_OPTIONS: readonly KOption[] = [
  plain("none", "しない"),
  plain("daily", "毎日"),
  plain("weekly", "毎週"),
  plain("monthly", "毎月"),
];
const TIME_OPTIONS: readonly KOption[] = ["06:00", "09:00", "12:00", "17:00"].map((t) => plain(t, t));
/** 運営が配っているスキルのうち、決まった時に回せる物 */
export const SKILL_OPTIONS: readonly KOption[] = [
  plain("none", "実行させない（人がやる）"),
  plain("ledger", "台帳に入れる"),
  plain("invoice", "請求書を作る"),
  plain("reply", "問い合わせに一次返信する"),
];

// ---------------------------------------------------------------- (a)(d) 一覧
const COLUMNS: ListColumn<TicketRowData>[] = [
  {
    key: "kind",
    header: "種別",
    cell: (r) => <ColorTag color={colorOf(sampleKind(r.kind))}>{r.kind}</ColorTag>,
  },
  { key: "number", header: "番号", dim: true, cell: (r) => r.number },
  { key: "title", header: "題名", title: true, cell: (r) => <RowTitle href={r.href}>{r.title}</RowTitle> },
  {
    key: "repeat",
    header: "くり返し",
    cell: (r) => (r.repeat ? <RowLead icon={<Repeat size={14} aria-hidden="true" />}>{r.repeat}</RowLead> : null),
  },
  {
    key: "stage",
    header: "状態",
    cell: (r) => <ColorTag color={colorOf(sampleStage(r.stage))}>{r.stage}</ColorTag>,
  },
  {
    key: "assignee",
    header: "担当者",
    cell: (r) => (
      <span className="k-list-who">
        <Avatar id={r.assignee} name={r.assignee} />
        {r.assignee}
      </span>
    ),
  },
  { key: "due", header: "期限", cell: (r) => r.due },
];
const REPEAT_FILTER: ListGroup<TicketRowData> = {
  key: "repeat",
  label: "くり返し",
  options: [
    { value: "repeat", label: "くり返す" },
    { value: "once", label: "1 回だけ" },
  ],
  of: (r) => (r.repeat ? "repeat" : "once"),
};
const SEARCH: ListSearch<TicketRowData> = {
  label: "番号・題名・スキルで探す",
  text: (r) => `${r.number} ${r.title} ${r.repeat ?? ""} ${r.skill ?? ""} ${r.assignee}`,
};

function TicketList({ p }: { p: TicketRepeatViewProps }) {
  const repeats = p.rows.filter((r) => r.repeat).length;
  return (
    <PageBody labelledBy={TITLE_ID}>
      <PageHeader
        id={TITLE_ID}
        title="チケット"
        sub="決まった時に回す仕事は、くり返すチケットとして置きます。印の付いた行は、その時刻に自分のAIがスキルで実行します"
        actions={
          <HeadActs>
            <TextLink
              href={p.createHref}
              {...(p.onCreate
                ? {
                    onClick: (e: MouseEvent<HTMLAnchorElement>) => {
                      e.preventDefault();
                      p.onCreate?.();
                    },
                  }
                : {})}
            >
              チケットを作る
            </TextLink>
          </HeadActs>
        }
      />
      {p.rows.length === 0 ? (
        <Section label="チケット">
          <Empty title="チケットはまだありません">
            「チケットを作る」で作れます。作る時に「くり返す」を選ぶと、決まった時刻に自分のAIがスキルで実行します。
          </Empty>
        </Section>
      ) : (
        <Section label="チケットの一覧">
          <Note>{`くり返すチケットは ${repeats} 件です。くり返しの時刻と実行させるスキルは、チケットの詳細で変えられます。`}</Note>
          <ListTable
            label="チケットの一覧"
            columns={COLUMNS}
            rows={p.rows}
            rowKey={(r) => r.id}
            groups={[REPEAT_FILTER]}
            search={SEARCH}
            {...(p.only ? { init: { picks: { repeat: p.only } } } : {})}
          />
        </Section>
      )}
    </PageBody>
  );
}

// ---------------------------------------------------------------- (b) 詳細
/** 属性の並びの値の差し替え（状態・期限・開始日・PJコード）。ほかの行は本番の部品の見本の欄のまま */
function valuesOf(
  stage: string,
  today: string,
  due: string,
  start: string | null,
  onDue?: (ymd: string | null) => void,
): PropValues {
  return {
    stage: <KSelect label="状態" labelHidden name="repeat-stage" size="row" options={STAGE_OPTIONS} value={stage} />,
    due: (
      <DateField
        label="期限"
        name="repeat-due"
        value={due}
        today={today}
        min={today}
        {...(onDue ? { onChange: onDue } : {})}
      />
    ),
    start: <DateField label="開始日" name="repeat-start" value={start} today={today} clearable />,
    pj: null,
  };
}

function TicketDetail({ d }: { d: RepeatDetailData }) {
  return (
    <NotionDetailPage
      title={d.title}
      talk={
        <Section title="これまでに回った記録">
          <List label="これまでに回った記録">
            {d.runs.map((r) => (
              <Item key={r.id} lead={<Bot size={16} aria-hidden="true" />} title={r.title} note={r.note} />
            ))}
          </List>
        </Section>
      }
      slots={{
        values: valuesOf("todo", d.today, d.due, d.start),
        propsAfter: (
          <>
            <PropRow icon={Repeat} name="くり返し" propKey="repeat">
              <span>{d.repeat}</span>
            </PropRow>
            <PropRow icon={Bot} name="実行" propKey="run">
              <span>{d.run}</span>
            </PropRow>
            <PropRow icon={CalendarClock} name="次に回る時" propKey="next">
              <span>{d.next}</span>
            </PropRow>
          </>
        ),
        doc: (
          <section className="k-f4d-body-wrap k-detail-body" aria-label="本文">
            <div className="k-detail-doc">
              {d.sections.map((s) => (
                <section key={s.key} className="k-section" aria-label={s.label}>
                  <h2>{s.label}</h2>
                  <Prose>{s.text}</Prose>
                </section>
              ))}
            </div>
          </section>
        ),
      }}
    />
  );
}

// ---------------------------------------------------------------- (c) 作る小窓
function CreateWindow({ c, acts }: { c: RepeatCreateData; acts: RepeatCreateActs | undefined }) {
  return (
    <TicketPeek
      place="center"
      open
      onOpenChange={acts ? (o) => (o ? undefined : acts.onClose()) : noop}
      label="チケットを作る"
    >
      <NotionTicket
        compact
        creating
        mode="empty"
        activity={false}
        title={c.title}
        slots={{
          values: valuesOf(
            "todo",
            c.today,
            c.due,
            null,
            acts ? (ymd) => (ymd ? acts.onChange({ due: ymd }) : undefined) : undefined,
          ),
          propsAfter: (
            <>
              <PropRow icon={Repeat} name="くり返す" propKey="repeat">
                <KSelect
                  label="くり返す"
                  labelHidden
                  name="repeat-every"
                  size="row"
                  options={EVERY_OPTIONS}
                  value={c.every}
                  {...(acts
                    ? {
                        onChange: (v: string | null) => {
                          const every = EVERY_KEYS.find((k) => k === v);
                          if (every) acts.onChange({ every });
                        },
                      }
                    : {})}
                />
              </PropRow>
              <PropRow icon={Clock} name="時刻" propKey="repeat-time">
                <KSelect
                  label="くり返す時刻"
                  labelHidden
                  name="repeat-time"
                  size="row"
                  options={TIME_OPTIONS}
                  value={c.time}
                  {...(acts ? { onChange: (v: string | null) => (v ? acts.onChange({ time: v }) : undefined) } : {})}
                />
              </PropRow>
              <PropRow icon={Bot} name="自分のAIに実行させるスキル" propKey="repeat-skill" full>
                <KSelect
                  label={`${c.aiName}に実行させるスキル`}
                  labelHidden
                  name="repeat-skill"
                  size="row"
                  options={SKILL_OPTIONS}
                  value={c.skill}
                  {...(acts ? { onChange: (v: string | null) => (v ? acts.onChange({ skill: v }) : undefined) } : {})}
                />
              </PropRow>
            </>
          ),
        }}
        foot={
          <>
            <Button variant="outlined" onClick={acts?.onDraft}>
              下書きのまま閉じる
            </Button>
            <Button onClick={acts?.onSubmit}>作る</Button>
          </>
        }
      />
    </TicketPeek>
  );
}

export function TicketRepeatView(p: TicketRepeatViewProps) {
  if (p.detail) return <TicketDetail d={p.detail} />;
  return (
    <>
      <TicketList p={p} />
      {p.create ? <CreateWindow c={p.create} acts={p.createActs} /> : null}
    </>
  );
}
