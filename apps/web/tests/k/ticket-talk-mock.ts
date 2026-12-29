// 外枠の右のパネル（#k-ai-dock・K-2062）の「高本のAI」のタブを、チケットの詳細で使う試験の道具（K-764 が持つ）。
//   詳細と帯は前からの土台 tests/features/F5/approve-complete.harness.ts の mockApi（getTicket・実行の一覧・自分の情報）。
//   会話は「話す」と同じ自分の AI との会話（features/F5/room/dock-talk.tsx）。次の口だけを網の手前で重ねる（後から足した route が先に当たる・当たらない道は fallback で土台へ）：
//     GET  /api/v1/conversations               … listConversations（いちばん新しい会話を開く。会話が無ければ 0 件）
//     POST /api/v1/conversations               … createConversation（まだ話していない時に、言う口の前に 1 回）
//     GET  /api/v1/conversations/:id           … getConversation
//     POST /api/v1/conversations/:id/messages  … sendConversationMessage ← { text, seeing? } → 201 { data: { id, conversation_id, job_id } }
//     POST /api/v1/conversations/:id/stop      … stopConversation（K-758）
//     GET  /api/v1/conversations/:id/messages  … listConversationMessages（K-757・古い行）
//     GET  /api/v1/conversations/:id/stream    … streamConversation（K-759）
//     GET  /api/v1/clones/me                   … getMyClone（PC の状態と名前・K-753）
//   チケットごとの会話の口（/tickets/:id/agent-session）は画面から呼ばなくなった。呼ばれたら agentSession に数える（0 のまま）
//   会話の行の組み立ては talk-mock.ts（K-762）の msgOf・view・working を使う。固定の待ちは使わない。
//   テストはチケットを作る人が書き、実装する人は変えない（D-128.125）
import type { Page, Request, Route } from "@playwright/test";
import { TICKET, mockApi, type Band, type Mock, type Reply } from "../features/F5/approve-complete.harness";
import { dockAiTab, dockBox, dockTalk } from "../_lib/dock";
import { cloneMe, type PcState } from "./room-mock";
import { JOB, at, msgOf, sse, view, working } from "./talk-mock";

export { TICKET };
export const TCONV = "0193c5a0-0000-7000-8000-0000000c0101";
/** 下絵 tk-talk-panel の 2 行（10/19 の追加対応を外す相談） */
export const PANEL_MSGS = () => [
  msgOf({
    who: "me",
    at: at(0, "10:41"),
    text: "鈴木さんの書き込みのとおり、10/19 の追加対応は無償だったので外して作り直して",
  }),
  msgOf({
    who: "ai",
    at: at(0, "10:41"),
    text: "10/19 分（30,000 円）を外すと、合計は 1,716,000 円から 1,683,000 円になります。成果物を作り直してよければ、続けて任せてください。",
  }),
];
/** 詳細で話す時に添える「見ている物」（札の字と、言う口の体の seeing） */
export const SEEING = { label: "EG-133 11 月分の請求書を送る", ticket_id: TICKET };
export const session = (o: Record<string, unknown> = {}) =>
  view(
    { messages: PANEL_MSGS(), ...o },
    { id: TCONV, title: "10/19 の追加対応を外す", talk_kind: "clone", ticket_id: null },
  );

export interface TicketTalkMock {
  api: Mock;
  /** 会話の一覧を読んだ回数 */
  lists: number;
  /** 会話 1 本（getConversation）を読んだ回数 */
  reads: number;
  creates: number;
  /** 前のチケットごとの会話の口に飛んだ物（0 のまま） */
  agentSession: string[];
  says: Record<string, unknown>[];
  stops: string[];
  streams: string[];
  writes: string[];
  on: {
    list: () => Reply;
    session: () => Reply;
    say: (body: Record<string, unknown>) => Reply;
    stop: () => Reply;
    stream: () => string | null;
  };
  hold: () => () => void;
  gate: Promise<void>;
  /** 流れの口に答えず、開いたままにする（閉じると requestfailed が起きる） */
  hang: boolean;
}

export async function mockTicketTalk(
  page: Page,
  o: { band?: Band; pc?: PcState; session?: Record<string, unknown> } = {},
): Promise<TicketTalkMock> {
  const api = await mockApi(page, o.band);
  const pc = o.pc ?? "live";
  const t: TicketTalkMock = {
    api,
    lists: 0,
    reads: 0,
    creates: 0,
    agentSession: [],
    says: [],
    stops: [],
    streams: [],
    writes: [],
    gate: Promise.resolve(),
    hang: false,
    hold: () => {
      let open = () => {};
      t.gate = new Promise<void>((r) => (open = r));
      return () => open();
    },
    on: {
      list: () => ({
        status: 200,
        body: {
          data: o.session
            ? [{ id: TCONV, title: "10/19 の追加対応を外す", updated_at: at(0, "10:41"), last_text: null }]
            : [],
          meta: { limit: 30 },
        },
      }),
      session: () => ({ status: 200, body: { data: o.session ?? session({ messages: [] }) } }),
      say: () => ({
        status: 201,
        body: { data: { id: "0193c5a0-0000-7000-8000-0000000d0101", conversation_id: TCONV, job_id: JOB } },
      }),
      stop: () => ({ status: 201, body: { data: { state: "stopping" } } }),
      stream: () => sse("ready"),
    },
  };
  const json = (route: Route, r: Reply) =>
    route.fulfill({ status: r.status, contentType: "application/json", body: JSON.stringify(r.body) });
  await page.route(
    /\/api\/v1\/(tickets\/[^/]+\/agent-session|conversations(\/|\?|$)|clones\/me$)/,
    async (route: Route, req: Request) => {
      const p = new URL(req.url()).pathname;
      const post = req.method() === "POST";
      if (post) t.writes.push(`POST ${p}`);
      if (p === "/api/v1/clones/me") return json(route, { status: 200, body: { data: cloneMe(pc) } });
      if (p.includes("/agent-session")) {
        t.agentSession.push(`${req.method()} ${p}`);
        return route.fallback();
      }
      if (p === "/api/v1/conversations") {
        if (!post) {
          t.lists++;
          return json(route, t.on.list());
        }
        t.creates++;
        return json(route, { status: 201, body: { data: { id: TCONV, conversation_id: TCONV } } });
      }
      if (/\/conversations\/[^/]+$/.test(p) && !post) {
        t.reads++;
        return json(route, t.on.session());
      }
      if (/\/conversations\/[^/]+\/messages$/.test(p) && post) {
        const body = (req.postDataJSON() ?? {}) as Record<string, unknown>;
        t.says.push(body);
        await t.gate;
        return json(route, t.on.say(body));
      }
      if (/\/conversations\/[^/]+\/stop$/.test(p) && post) {
        t.stops.push(p.split("/").at(-2)!);
        await t.gate;
        return json(route, t.on.stop());
      }
      if (/\/conversations\/[^/]+\/stream$/.test(p)) {
        t.streams.push(p.split("/").at(-2)!);
        // 流れを開いたまま（答えを返さない）にする：区画を閉じたときに画面が要求を取り消すかを見る（K764-UI-013）
        if (t.hang) return;
        const body = t.on.stream();
        return body === null
          ? json(route, { status: 503, body: { error: "error", code: "E-TALK-020" } })
          : route.fulfill({ status: 200, headers: { "content-type": "text/event-stream" }, body });
      }
      if (/\/conversations\/[^/]+\/messages$/.test(p))
        return json(route, { status: 200, body: { data: [], meta: { limit: 50 } } });
      return route.fallback();
    },
  );
  return t;
}

export { dock as panel } from "../_lib/dock";
export const aiTab = (p: Page) => dockAiTab(p);
export const aiRegion = dockTalk;
export const panelBox = (p: Page) => dockBox(p);
export { working };
