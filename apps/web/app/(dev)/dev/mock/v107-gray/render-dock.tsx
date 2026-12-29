"use client";
// どこでも開ける AI の右のパネルの下見（K-2061）の描き手。本物の外枠（Shell）と本物の会話の欄（AiTalk）に、見本の相手と見本の画面を渡す（口は呼ばない）。
//   外枠は 1 つのままで画面だけが替わる。だから画面を移っても、会話も書きかけも続く
import { useEffect, useState, type ReactNode } from "react";
import { MeSub, PageBody, Shell, SubPage, Toaster, type Crumb, type ShellAi } from "@/components/k";
import { AiTalk } from "@/components/k/talk";
import { SAMPLE_STAGES } from "@/features/F4/ticket-list/sample-masters";
import { ListSearch, ListTools } from "@/features/F4/ticket-list/list-filter";
import { ListTable } from "@/features/F4/ticket-list/list-table";
import "@/features/F4/ticket-list/ticket-list.css";
import { PageTop } from "@/features/F4/doc/notion/notion-parts";
import { CreateHeadV2 } from "@/features/F5/room/create-talk";
import { RoomHead } from "@/features/F5/room/head";
import { SKILL_TAB } from "@/features/F5/room/room-frame";
import { ChatBar, ConvList, RoomTalkHead, type ConvItem } from "@/features/F5/room/talk";
import "@/features/F5/room/room.css";
import "@/features/F5/room/room-fixed.css";
import "@/features/F5/room/talk-place.css";
import { Composer, ThreadFilters, ThreadList } from "@/features/F6/thread/views";
import { GROUP_ROWS } from "@/features/F7/saved/sample";
import { KnowledgeLayout } from "@/features/F9/knowledge/knowledge-layout";
import { PageView } from "@/features/F9/knowledge/page-views";
import { INVOICE, INVOICE_DOC, PLACE, treeFor } from "@/features/F9/knowledge/samples";
import { ProfileBody, type ProfileState } from "@/features/F10/account/profile";
import { WsHead, WsSub } from "@/features/F10/invite/views";
import { RequestList } from "@/features/F11/requests/list";
import { RequestDetail } from "@/features/F11/requests/views";
import "@/features/F11/requests/requests.css";
import { NotionCreateForm } from "../f4v2/notion-create";
import { TicketColumn, roomSub, roomSubShort } from "../f5/states/room-pages";
import { THREAD_FULL } from "../f6/thread-data";
import { COLUMNS, GroupHead, groupCrumbs } from "../f7/states/overview";
import { SignalsSample } from "./render-signals";
import { caseOf, placeOf, type Place } from "./talk-cases";
import { dropSamples, useTalkSim, type Sim } from "./talk-sim";

export type DockScreen = "list" | "ticket" | "create" | "knowledge" | "requests" | "settings" | "me" | "talk";
export interface DockMockProps {
  screen?: DockScreen;
  /** 会話の場合（talk-cases.ts の CASES） */
  state?: string;
  open?: boolean;
  onScreen?: (screen: DockScreen) => void;
}

const AI_NAME = "高本のAI";
const TICKET = "セイコー様へ 11 月分の請求書を送る";
const ME: ProfileState = { memberId: "taka", name: "高本 聖斗", nick: "高本", email: "takamoto@engine-base.example" };
const noop = (): void => undefined;
const TALK: Place = {
  ...placeOf("room"),
  start: { title: "何でも話せます", text: "いま見ている画面のことも、別の仕事のことも", picks: ["今日やることは？"] },
};

/** 外枠の行き先 → 下見の画面。無い行き先は今の画面のまま */
export function dockScreenOf(href: string): DockScreen | undefined {
  const path = href.split("?")[0] ?? "";
  if (path.startsWith("/ai")) return "talk";
  if (path.startsWith("/knowledge")) return "knowledge";
  if (path === "/tickets/new") return "create";
  if (path.startsWith("/tickets")) return "list";
  if (path.startsWith("/requests")) return "requests";
  if (/^\/(account|notifications|setup|mfa-setup|settings\/(app|credentials))/.test(path)) return "me";
  if (/^\/(settings|workspace|members|audit|company-model)/.test(path)) return "settings";
  return undefined;
}

const CONVS: readonly ConvItem[] = [{ id: "c1", title: "今週の段取り", sub: "今日 9:12", group: "今日" }];

function ListBody() {
  return (
    <div className="k-root k-list-page">
      <GroupHead view="list" />
      <div className="k-list-body">
        <section className="k-list-main" aria-labelledby="tickets-title">
          <ListSearch onQuery={noop} sampleStages={SAMPLE_STAGES} />
          <div className="k-list-panel">
            <ListTools columns={COLUMNS} />
            <ListTable
              rows={GROUP_ROWS}
              columns={["number", "title", "stage", "assignee", "due"]}
              sections={false}
              hasMore={false}
              loadingMore={false}
              moreError={null}
              onMore={noop}
            />
          </div>
        </section>
      </div>
    </div>
  );
}
function CreateBody() {
  return (
    <div className="k-root k-create-page">
      <CreateHeadV2 />
      <section className="k-create-wrap" aria-label="チケットを作る">
        <NotionCreateForm title="" body="" checks={[]} />
      </section>
    </div>
  );
}
function KnowledgeBody() {
  return (
    <KnowledgeLayout tree={{ data: treeFor("taka"), current: "p-invoice" }} place={`会社 › 経理 › ${INVOICE.title}`}>
      <PageView
        place={PLACE.invoice}
        title={INVOICE.title}
        desc={INVOICE.desc}
        acts={["must-on", "edit"]}
        must
        foot={INVOICE.foot}
        doc={INVOICE_DOC}
      />
    </KnowledgeLayout>
  );
}
function SettingsCard({ id, title }: { id: string; title: string }) {
  return (
    <section className="k-root k-page k-me-page" aria-labelledby={id}>
      <header className="k-page-head">
        <h1 id={id}>{title}</h1>
      </header>
      <SignalsSample />
    </section>
  );
}
function TalkPage({ talk }: { talk: ReactNode }) {
  const title = CONVS[0]?.title ?? "";
  return (
    <PageBody labelledBy="room-title" fixed>
      <RoomHead
        name={AI_NAME}
        initial="高"
        sub={roomSub({ ps: "PS2" })}
        subShort={roomSubShort({ ps: "PS2" })}
        active="talk"
        mobileChat
        extraTabs={SKILL_TAB}
      />
      <div className="k-room-body k-fixed">
        <div className="k-room-talk k-fixed" data-mview="chat">
          <ConvList items={CONVS} current="c1" />
          <section className="k-room-chat" aria-label="会話">
            <ChatBar title={title} name={AI_NAME} />
            {talk}
          </section>
        </div>
      </div>
    </PageBody>
  );
}
function Thread() {
  return (
    <div className="k-talk">
      <ThreadFilters active="all" mineCount={1} />
      <ThreadList items={THREAD_FULL} />
      <Composer />
    </div>
  );
}

interface ScreenView {
  /** flow の screen id（左のメニューの今いる所） */
  nav: string;
  crumbs: Crumb[];
  /** 「見ている物」の札 */
  seeing?: string;
  body: (talk: ReactNode) => ReactNode;
}
const TICKETS: Crumb = { label: "チケット", href: "/tickets" };
const VIEWS: Readonly<Record<DockScreen, ScreenView>> = {
  list: { nav: "tickets", crumbs: groupCrumbs("一覧"), seeing: "営業のチケットの一覧", body: () => <ListBody /> },
  ticket: {
    nav: "tickets",
    crumbs: [TICKETS, { label: "EG-128" }],
    seeing: `EG-128 ${TICKET}`,
    body: () => (
      <SubPage bar={<PageTop />}>
        <div className="k-detail">
          <TicketColumn title={TICKET} top={false} />
        </div>
      </SubPage>
    ),
  },
  create: {
    nav: "tickets",
    crumbs: [TICKETS, { label: "作る" }],
    seeing: "作りかけのチケット",
    body: () => <CreateBody />,
  },
  knowledge: {
    nav: "knowledge",
    crumbs: [{ label: "ナレッジ", href: "/knowledge" }, { label: "会社" }, { label: "経理" }, { label: INVOICE.title }],
    seeing: `ナレッジ「${INVOICE.title}」`,
    body: () => (
      <SubPage title="ナレッジ">
        <KnowledgeBody />
      </SubPage>
    ),
  },
  settings: {
    nav: "company-settings",
    crumbs: [{ label: "ワークスペースの管理" }, { label: "設定" }],
    seeing: "ワークスペースの設定",
    body: () => (
      <>
        <WsHead name="ENGINE BASE" initial="E" />
        <div className="k-me-wrap">
          <WsSub active="settings" enabled={["members", "rules", "log", "ai", "settings"]} />
          <SettingsCard id="dock-settings" title="設定" />
        </div>
      </>
    ),
  },
  me: {
    nav: "account",
    crumbs: [{ label: "自分の設定", href: "/account" }, { label: "プロフィール" }],
    seeing: "自分の設定",
    body: () => (
      <SubPage title="自分の設定">
        <div className="k-me-wrap">
          <MeSub current="profile" />
          <ProfileBody p={ME} />
        </div>
      </SubPage>
    ),
  },
  requests: {
    nav: "requests",
    crumbs: [{ label: "届いた依頼" }],
    seeing: "届いた依頼",
    body: () => (
      <SubPage title="届いた依頼">
        <div className="k-root k-f11q-wrap" data-mobile="detail">
          <RequestList current="r1" />
          <RequestDetail />
        </div>
      </SubPage>
    ),
  },
  talk: {
    nav: "clone-chat",
    crumbs: [{ label: AI_NAME }, { label: "話す" }],
    body: (talk) => <TalkPage talk={talk} />,
  },
};

function talkOf(sim: Sim, seeing: string | undefined, head?: ReactNode) {
  return (
    <AiTalk
      port={sim.port}
      tools={sim.tools}
      label={`${AI_NAME} に話す`}
      placeholder={`${AI_NAME} に話す`}
      start={TALK.start}
      {...(seeing ? { seeing } : {})}
      {...(head ? { head } : {})}
    />
  );
}

function Scene({ screen, state, open, onScreen }: Required<DockMockProps>) {
  const c = caseOf(state);
  const sim = useTalkSim(TALK, c);
  const view = VIEWS[screen];
  const here = screen === "talk";
  useEffect(() => dropSamples(document.body, c.run), [c.run]);
  const ai: ShellAi = {
    name: AI_NAME,
    here,
    defaultOpen: open,
    href: "/ai/talk",
    onNew: sim.clear,
    body: here ? null : talkOf(sim, view.seeing),
    ...(screen === "ticket" ? { tab: { label: "やり取り", count: 1, body: <Thread /> } } : {}),
  };
  return (
    <Toaster>
      <Shell
        role="R2"
        screen={view.nav}
        crumbs={view.crumbs}
        workspace={{ name: "ENGINE BASE", initial: "E" }}
        member={{ name: "高本", initial: "高" }}
        badges={{ approvals: 2 }}
        notices={3}
        onNotices={noop}
        onSearch={noop}
        onCreate={() => onScreen("create")}
        bridgeConnected
        theme="light"
        ai={ai}
      >
        {view.body(talkOf(sim, undefined, <RoomTalkHead title={CONVS[0]?.title ?? ""} threads />))}
      </Shell>
    </Toaster>
  );
}

export function DockMock({ screen = "list", state = "ready", open = true, onScreen }: DockMockProps) {
  const [own, setOwn] = useState(screen);
  useEffect(() => setOwn(screen), [screen]);
  return <Scene key={`${state}-${open}`} screen={own} state={state} open={open} onScreen={onScreen ?? setOwn} />;
}

export const DOCK_VIEWS: Readonly<Record<string, () => ReactNode>> = {
  "v107-dock-list": () => <DockMock screen="list" />,
  "v107-dock-closed": () => <DockMock screen="list" open={false} />,
  "v107-dock-ticket": () => <DockMock screen="ticket" />,
  "v107-dock-create": () => <DockMock screen="create" />,
  "v107-dock-knowledge": () => <DockMock screen="knowledge" />,
  "v107-dock-settings": () => <DockMock screen="settings" />,
  "v107-dock-me": () => <DockMock screen="me" />,
  "v107-dock-requests": () => <DockMock screen="requests" />,
  "v107-dock-talk": () => <DockMock screen="talk" />,
  "v107-dock-no-pc": () => <DockMock screen="list" state="no-pc" />,
};
