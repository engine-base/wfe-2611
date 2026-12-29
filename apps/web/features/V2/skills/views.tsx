"use client";
// スキル /ai/skills（K-2006・下絵）。値を受け取って描くだけ（口は呼ばない）。
//   決める人 2026-12-27：人とは別の AI の担い手は置かない。1 人ずつが自分のAI を持ち、仕事はチケットで進める。
//   自分のAI がチケットに対して実行できる事が「スキル」。運営が管理して配り、使う側は自分のAI で使う・使わないを選ぶ。
//   三画面（features/V2/detail の Panes）：左に運営が配っているスキルの表（絞り込みと検索つき）・右に選んだ 1 つ（Detail）。
//   右の 1 つ：何をするスキルか・使う／使わないの切り替え・承認の要る／要らないと操作する外部サービス・運営が配った版・最近使ったチケット。
//   外部サービスをつなぐ画面は Kaname に置かない（決める人 2026-12-27）：つなぐのは AI の側のコネクタ。ログインが要るサービスは、
//   本番の「預けたログイン情報」に預けた物で自分のAI が操作する。ここに出すのは「操作できるか・まだ預けていないか」だけ。
//   表はチケットの一覧と同じ表（features/V2/list-table の ListTable）。1023 以下は一覧 → 行を押すと中身 →「一覧へ」
import { Ticket } from "lucide-react";
import type { ReactNode } from "react";
import { AiDockSlot } from "@/components/k/ai-dock-slot";
import { AppLink } from "@/components/k/app-link";
import { Badge, Callout, Empty, NoAccess, PageBody } from "@/components/k";
import { PageHeader, Section } from "@/components/k";
import { type BadgeTone } from "@/components/k";
import { Switch } from "@/components/k/switch";
import { ListTable, RowTitle } from "@/features/V2/list-table";
import { type ListColumn, type ListGroup, type ListSearch } from "@/features/V2/list-table";
import { RoomTabs, type RoomExtraTab, type RoomTab } from "@/features/F5/room/head";
import { Detail, DetailSection, Facts, Panes, type TagData } from "@/features/V2/detail";
import { ROOM_TAB_LINKS, roomExtraTabs } from "@/features/V2/room-tabs";
import { Inline, Item, List, Note, Text } from "@/features/V2/parts";
import "@/features/V2/list-roomy.css";

/** 外に出るか：none＝出ない（承認なしで実行できる）／approval＝外に出る（人の承認が要る） */
export type SkillOut = "none" | "approval";
const OUT_LABEL: Record<SkillOut, string> = { none: "出ない", approval: "承認が要る" };
const OUT_TONE: Record<SkillOut, BadgeTone> = { none: "success", approval: "warning" };
const OUT_NOTE: Record<SkillOut, string> = {
  none: "外に出ないので、承認なしで実行します",
  approval: "外に出る前に、人が承認します。承認するまで外には出ません",
};

/** このスキルが操作する外部サービス（無ければ Kaname の中だけで動く） */
export interface SkillService {
  name: string;
  /** 自分のAI が操作できる（AI の側のコネクタが在る・ログイン情報を預けてある） */
  linked: boolean;
  /** 本番の「預けたログイン情報」の道 */
  href: string;
}

/** このスキルを最近使ったチケット */
export interface SkillRecent {
  id: string;
  /** チケットの題名 */
  title: string;
  /** いつ・どうなったか（例「12/26 09:12 · 承認されて送った」） */
  note: string;
}

export interface SkillView {
  id: string;
  name: string;
  /** 1 行の説明（表の題名の下） */
  desc: string;
  /** 自分のAI で使っている */
  on: boolean;
  out: SkillOut;
  /** 何をするスキルか（右の中身） */
  does: string;
  service?: SkillService;
  /** 運営が配った版（例「第 3 版」）と配った日 */
  version: string;
  dealtAt: string;
  recent: readonly SkillRecent[];
  /** 管理者が「ワークスペースの全員に使わせない」にしている */
  wsOff?: boolean;
  /** 行を押して右に開く先（下絵では状態の道） */
  href?: string;
}

export interface SkillsViewProps {
  /** 見ている人のAI の名前（例「高本のAI」） */
  aiName: string;
  skills: readonly SkillView[];
  /** 右に開いているスキルの id（無ければ 1 つ目） */
  selectedId?: string;
  /** 管理者が見ている（「ワークスペースの全員に使わせない」の切り替えが出る） */
  admin?: boolean;
  /** 自分のAI を持たない役（閲覧のみ）が開いた */
  denied?: boolean;
  /** 1023 以下でどちらを出すか（一覧 → 行を押すと中身）。広い幅は両方出る */
  mview?: "list" | "detail";
  /** 中身から一覧へ戻る先（1023 以下） */
  backHref?: string;
  /** 行の題名を押した時（渡すと、道を移らずに右の中身を替える） */
  onSelect?: (id: string) => void;
  /** 「使う」の切り替え・「ワークスペースの全員に使わせない」の切り替えを押した時（スキルの id） */
  onUse?: (id: string) => void;
  onWsOff?: (id: string) => void;
  /** 狭い幅の「一覧へ」を押した時（渡すと、道を移らずに一覧の側へ戻す） */
  onBack?: () => void;
  /** 頭のタブの道と、足す行（渡さなければ下絵の道）。本物の頁が本体の道を渡す（K-2021） */
  tabLinks?: Partial<Record<RoomTab, string>>;
  tabExtra?: readonly RoomExtraTab[];
  /** 「知っていること」の行き先（渡さなければ押しても動かないボタン） */
  knowledgeHref?: string;
  /** 切り替えの答えを待っているスキルの id。その間、そのスキルの切り替えは押せない */
  busyId?: string;
  /** 選んだスキルの最近使ったチケットを読んでいる間（loading）・読めなかった時（error）。渡さなければ recent の並び */
  recentState?: "loading" | "error";
  /** 一覧の代わりに中身の所へ出す物（読み込み中の棒・読めない箱） */
  content?: ReactNode;
}

const TITLE_ID = "skills-title";

/** 使うのにログイン情報が要る（まだ預けていない） */
const needsService = (s: SkillView): boolean => s.service !== undefined && !s.service.linked;
const useLabel = (s: SkillView): string => (s.wsOff ? "使わせない" : s.on ? "使っている" : "使っていない");
const useTone = (s: SkillView): BadgeTone => (s.wsOff ? "danger" : s.on ? "success" : "neutral");

const skillColumns = (onSelect?: (id: string) => void): ListColumn<SkillView>[] => [
  {
    key: "name",
    header: "スキル",
    wrap: true,
    cell: (r) => (
      <RowTitle sub={r.desc} href={r.href} {...(onSelect ? { onPick: () => onSelect(r.id) } : {})}>
        {r.name}
      </RowTitle>
    ),
  },
  { key: "use", header: "使う", cell: (r) => <Badge tone={useTone(r)}>{useLabel(r)}</Badge> },
  { key: "out", header: "外に出る", cell: (r) => <Badge tone={OUT_TONE[r.out]}>{OUT_LABEL[r.out]}</Badge> },
];
const SKILL_FILTER: ListGroup<SkillView> = {
  label: "使う",
  options: [
    { value: "on", label: "使っている" },
    { value: "off", label: "使っていない" },
  ],
  of: (r) => (r.on && !r.wsOff ? "on" : "off"),
};
const SKILL_SEARCH: ListSearch<SkillView> = {
  label: "スキルの名前・説明で探す",
  text: (r) => `${r.name} ${r.desc} ${r.service?.name ?? ""} ${OUT_LABEL[r.out]}`,
};

/** 右の 1 つの「何をする所か」の 1 行 */
function askOf(s: SkillView, aiName: string): string {
  if (s.wsOff) return "管理者が、ワークスペースの全員に使わせない設定にしています";
  if (needsService(s))
    return `使うには ${s.service?.name ?? "外部サービス"} のログイン情報が要ります。預けてから「使う」を入れます`;
  if (!s.on) return `${aiName}は今このスキルを使いません。「使う」を入れると、チケットで使えるようになります`;
  return s.out === "approval"
    ? `${aiName}がチケットで使います。外に出る前に、必ず人の承認を通ります`
    : `${aiName}がチケットで使います。外に出ないので、承認なしで実行します`;
}

/** 「使う」の切り替えを押せない訳（押せる時は無し） */
function lockOf(s: SkillView, admin: boolean): string | undefined {
  if (s.wsOff && !admin) return "管理者が、ワークスペースの全員に使わせない設定にしています";
  if (needsService(s)) return `${s.service?.name ?? "外部サービス"} のログイン情報をまだ預けていません`;
  return undefined;
}

/** 選んだ 1 つ：使う／使わない → 何をするか → 承認と操作する外部サービス → 運営が配った版 → 最近使ったチケット */
function SkillDetail({ s, aiName, admin, p }: { s: SkillView; aiName: string; admin: boolean; p: SkillsViewProps }) {
  const tags: readonly TagData[] = [
    { label: useLabel(s), tone: useTone(s) },
    { label: `外に出る：${OUT_LABEL[s.out]}`, tone: OUT_TONE[s.out] },
    ...(needsService(s) ? [{ label: "ログイン情報が要る", tone: "warning" as const }] : []),
  ];
  const lock = lockOf(s, admin);
  const busy = p.busyId === s.id ? BUSY_NOTE : undefined;
  const useLock = lock ?? busy;
  return (
    <Detail
      tags={tags}
      title={s.name}
      ask={askOf(s, aiName)}
      {...(needsService(s) && s.service
        ? { acts: <AppLink href={s.service.href}>{`${s.service.name} のログイン情報を預ける`}</AppLink> }
        : {})}
    >
      <DetailSection title="使う・使わない">
        <Facts
          items={[
            {
              k: `${aiName}で使う`,
              v: (
                <Switch
                  checked={s.on && !s.wsOff}
                  label={`${s.name} を${aiName}で使う`}
                  text={{ on: "使う", off: "使わない" }}
                  {...(useLock ? { lockedNote: useLock } : {})}
                  {...(p.onUse ? { onToggle: () => p.onUse?.(s.id) } : {})}
                />
              ),
            },
            ...(admin
              ? [
                  {
                    k: "ワークスペースの全員に使わせない",
                    v: (
                      <Switch
                        checked={s.wsOff ?? false}
                        label={`${s.name} をワークスペースの全員に使わせない`}
                        text={{ on: "使わせない", off: "使わせている" }}
                        {...(busy ? { lockedNote: busy } : {})}
                        {...(p.onWsOff ? { onToggle: () => p.onWsOff?.(s.id) } : {})}
                      />
                    ),
                  },
                ]
              : []),
          ]}
        />
        {lock ? <Note>{`今は切り替えられません：${lock}。`}</Note> : null}
        {admin ? (
          <Note>「使わせない」にすると、全員のAI からこのスキルが外れます。1 人ずつの「使う」より先に効きます。</Note>
        ) : null}
      </DetailSection>
      <DetailSection title="何をするスキルか">
        <Text>{s.does}</Text>
      </DetailSection>
      <DetailSection title="承認と操作する外部サービス">
        <Facts
          items={[
            {
              k: "外に出る",
              v: (
                <Inline>
                  <Badge tone={OUT_TONE[s.out]}>{OUT_LABEL[s.out]}</Badge>
                </Inline>
              ),
            },
            { k: "承認", v: OUT_NOTE[s.out] },
            {
              k: "操作する外部サービス",
              v: s.service ? (
                <Inline>
                  {s.service.name}
                  <Badge tone={s.service.linked ? "success" : "warning"}>
                    {s.service.linked ? "自分のAI が操作できる" : "ログイン情報をまだ預けていない"}
                  </Badge>
                </Inline>
              ) : (
                "使わない（Kaname の中だけで動く）"
              ),
            },
          ]}
        />
      </DetailSection>
      <DetailSection title="運営が配った版">
        <Facts
          items={[
            { k: "版", v: s.version },
            { k: "配った日", v: s.dealtAt },
            { k: "管理", v: "運営（中身は運営が直して配る）" },
          ]}
        />
        <Note>スキルの中身は運営が管理します。直してほしい事・足してほしいスキルは、問い合わせで頼めます。</Note>
      </DetailSection>
      <DetailSection title="このスキルを最近使ったチケット">
        {p.recentState === "loading" ? null : p.recentState === "error" ? (
          <Note>{RECENT_FAILED}</Note>
        ) : s.recent.length > 0 ? (
          <List label="このスキルを最近使ったチケット">
            {s.recent.map((r) => (
              <Item key={r.id} lead={<Ticket size={16} aria-hidden="true" />} title={r.title} note={r.note} />
            ))}
          </List>
        ) : (
          <Note>まだ、このスキルを使ったチケットはありません。</Note>
        )}
      </DetailSection>
    </Detail>
  );
}

/** 頭のタブに足す行「スキル」（いまの場所） */
const TAB_EXTRA = roomExtraTabs(true);
/** 切り替えの答えを待つ間の、押せない訳 */
const BUSY_NOTE = "切り替えています";
const RECENT_FAILED = "このスキルを使ったチケットを読めませんでした。";

/** 頭：題「スキル」と、「（名前）のAI」の中のタブの並び（本体の部屋の頭と同じ形・同じ部品。いまの場所は「スキル」）。
 *  スキルは「（名前）のAI」の中の頁なので、パンくずは「（名前）のAI › スキル」・左のメニューは「（名前）のAI」が光る */
function SkillsHead({ sub, p }: { sub: string; p: SkillsViewProps }) {
  return (
    <header className="k-page-head k-room-head">
      <div className="k-room-who">
        <div>
          <h1 id={TITLE_ID}>スキル</h1>
          <p className="k-room-sub">{sub}</p>
        </div>
      </div>
      <RoomTabs
        active={null}
        links={p.tabLinks ?? ROOM_TAB_LINKS}
        extra={p.tabExtra ?? TAB_EXTRA}
        knowledgeHref={p.knowledgeHref}
      />
      <AiDockSlot />
    </header>
  );
}

export function SkillsView(p: SkillsViewProps) {
  const head = (
    <SkillsHead sub={`運営が配るスキルを、${p.aiName}で使うかどうかを選びます。外に出る物は人の承認を通ります`} p={p} />
  );
  if (p.denied)
    return (
      <PageBody labelledBy={TITLE_ID}>
        <PageHeader id={TITLE_ID} title="スキル" />
        <NoAccess />
      </PageBody>
    );
  // 読み込み中・読めない間も、題と部屋のタブは出したまま中身だけを替える（K-2046）
  if (p.content !== undefined)
    return (
      <PageBody labelledBy={TITLE_ID}>
        {head}
        {p.content}
      </PageBody>
    );
  if (p.skills.length === 0)
    return (
      <PageBody labelledBy={TITLE_ID}>
        {head}
        <Section label="スキル">
          <Empty title="運営がまだスキルを配っていません">
            スキルは、{p.aiName}がチケットに対して実行できる事（チケットを作る・メールを送る
            など）です。運営が配ると、ここに並びます。使うかどうかは、1 つずつ選べます。
          </Empty>
        </Section>
      </PageBody>
    );
  const selected = p.skills.find((s) => s.id === p.selectedId) ?? p.skills[0];
  const using = p.skills.filter((s) => s.on && !s.wsOff).length;
  return (
    <PageBody labelledBy={TITLE_ID} fixed>
      {head}
      <Panes
        label="スキル"
        wide
        {...(p.mview ? { mview: p.mview } : {})}
        {...(p.backHref ? { back: p.backHref } : {})}
        {...(p.onBack ? { onBack: p.onBack } : {})}
        {...(p.admin
          ? {
              head: (
                <Callout title="管理者として見ています">
                  自分のAI で使う・使わないのほかに、スキルごとに「ワークスペースの全員に使わせない」を選べます。
                </Callout>
              ),
            }
          : {})}
        list={
          <div className="k-v2d-pane-top">
            <Section title={`運営が配っているスキル（${p.skills.length}）`}>
              <Note>{`${p.aiName}が今使っているのは ${using} つです。外に出るスキルは、使っていても人の承認を通ります。`}</Note>
              <ListTable
                className="k-v2lt-roomy"
                label="運営が配っているスキル"
                columns={skillColumns(p.onSelect)}
                rows={p.skills}
                rowKey={(r) => r.id}
                {...(selected ? { openKey: selected.id } : {})}
                groups={[SKILL_FILTER]}
                search={SKILL_SEARCH}
              />
            </Section>
          </div>
        }
        detail={
          selected ? (
            <SkillDetail s={selected} aiName={p.aiName} admin={p.admin ?? false} p={p} />
          ) : (
            <Note>行を選ぶと、ここにスキルの中身が出ます。</Note>
          )
        }
      />
    </PageBody>
  );
}
