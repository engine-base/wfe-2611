// K-2060「AI と会話する所を 1 つの共通の部品 AiTalk に差し替える」の単体の試験のうち、共通の部品の決まりと PC の会話（ブラウザなし）。
//   行 K2060-UN-005〜013（11_tickets/K-2060.md）。押す・待つ・消えるは tests/k/k2060-one-talk-agent.spec.ts が見る
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { AgentChat } from "@/components/ai/agent-chat";
import { agentPort } from "@/components/ai/talk-port";
import { AiTalk, askedBefore, putBack, type AiTalkProps, type TalkItem, type TalkPort } from "@/components/k/talk";
import type { Agent, AgentChatModel } from "@/lib/agent";

const ME: TalkItem = { kind: "me", id: "m", text: "頼む" };
const draw = (port: Partial<TalkPort>, props: Partial<AiTalkProps> = {}): string =>
  renderToStaticMarkup(
    createElement(AiTalk, {
      port: { items: [ME], phase: "idle", onSend: () => undefined, ...port },
      label: "AI に話す",
      start: { title: "何から始めますか" },
      ...props,
    }),
  );

const AT = "2026-12-29T01:00:00Z";
type StateOf = NonNullable<Agent["state"]>;
const STATE = { conversation_id: "c1", conversation: null, messages: [], running_job_id: null, stopped: null };
const SAID = {
  messages: [
    { id: "m1", who: "me", text: "一覧を出して", at: AT },
    { id: "a1", who: "ai", text: "出しました", at: AT },
  ],
} satisfies Partial<StateOf>;
/** state に null を渡すと、会話を 1 度も読めていない形 */
function chatOf(
  state: Partial<StateOf> | null = {},
  agent: Partial<Agent> = {},
  model: Partial<AgentChatModel> = {},
): AgentChatModel {
  const a = {
    state: state ? { ...STATE, ...state } : null,
    conversationId: "c1",
    failed: [],
    prefs: { mode: "manual", model: null, effort: null },
    sending: false,
    running: false,
    working: false,
    loading: false,
    readFailed: false,
    reread: vi.fn(async () => undefined),
    missing: false,
    error: null,
    say: vi.fn(async () => true),
    answer: vi.fn(async () => true),
    ...agent,
  } as unknown as Agent;
  return { bridge: { connected: true, live: true }, state: "n", agent: a, ...model } as unknown as AgentChatModel;
}

describe("書く欄（K-2060）", () => {
  it("K2060-UN-005 続きを書いてある時、並べられる所では送っている間・止めている間も「送る」が押せる。空なら「止める」", () => {
    const draft = { text: "続き", onText: () => undefined };
    const onStop = () => undefined;
    for (const phase of ["sending", "stopping", "running"] as const) {
      const html = draw({ phase, queues: true, draft, onStop });
      expect(html, phase).toMatch(/data-do="send"[^>]*aria-disabled="false"/);
      expect(html, `${phase}：回る印を出さない`).not.toContain("k-spin");
    }
    expect(draw({ phase: "running", queues: true, onStop })).toContain('data-do="stop"');
    expect(draw({ phase: "stopping", draft, onStop }), "並べられない所は止めるのまま").toContain('data-do="stop"');
  });
  it("K2060-UN-006 送れなかった字は、送っている間に書き足した字を消さずに前へ戻す", () => {
    expect(putBack("頼む", "")).toBe("頼む");
    expect(putBack("頼む\n", " \n")).toBe("頼む\n");
    expect(putBack("頼む\n", "続き")).toBe("頼む\n続き");
  });
  it("K2060-UN-007 見ている物の札：ふつうは × で外せる。いつも添える所（seeingFixed）は × を出さない", () => {
    const seeing = "見積を作る";
    const can = draw({}, { seeing });
    expect(can).toContain("見ている：見積を作る");
    expect(can).toContain("見ている物を添えない");
    const fixed = draw({}, { seeing, seeingFixed: true });
    expect(fixed).toContain("見ている：見積を作る");
    expect(fixed).not.toContain("見ている物を添えない");
  });
});

describe("PC の会話（K-2060）", () => {
  it("K2060-UN-008 動いている間は、続きを送っている途中でも止められる。動いていなければ送っている形", () => {
    expect(agentPort(chatOf({}, { sending: true, working: true })).phase).toBe("running");
    expect(agentPort(chatOf({}, { sending: true })).phase).toBe("sending");
    const work = { job_id: "j", stopping: true, partial: null, status: null, elapsed_ms: 0, plan: null };
    expect(agentPort(chatOf({ work } as unknown as Partial<StateOf>, { working: true })).phase).toBe("stopping");
  });
  it("K2060-UN-009 会話を読めない：手元に無ければ「読めませんでした」と「もう一度読む」。手元に在れば会話を残して知らせだけ足す", () => {
    const none = chatOf(null, { readFailed: true });
    const gone = agentPort(none);
    expect(gone.view).toMatchObject({ kind: "stop", title: "会話を読めませんでした", act: { label: "もう一度読む" } });
    if (gone.view?.kind === "stop") gone.view.act?.onClick?.();
    expect(none.agent.reread).toHaveBeenCalledTimes(1);

    const kept = agentPort(chatOf(SAID, { readFailed: true }));
    expect(kept.view).toEqual({ kind: "ready" });
    expect(kept.items.map((i) => i.id)).toEqual(["m1", "a1"]);
    expect(kept.notices?.find((n) => n.id === "reread")?.act?.label).toBe("もう一度読む");
    expect(agentPort(chatOf(SAID)).notices).toEqual([]);
  });
  it("K2060-UN-010 PC の様子を読めない時は「PC がまだつながっていません」と言わず、もう一度読める", () => {
    const refetch = vi.fn();
    const port = agentPort(chatOf(null, {}, { state: "nb", bridge: null, readFailed: true, refetch }));
    expect(port.view).toMatchObject({ kind: "stop", title: "PC の様子を読めませんでした" });
    expect(port.notices).toEqual([]);
    if (port.view?.kind === "stop") port.view.act?.onClick?.();
    expect(refetch).toHaveBeenCalledTimes(1);
  });
  it("K2060-UN-011 返事の「もう一度」は、その返事の前の自分の言葉を同じ言葉で言う。言う言葉が無い・PC がまだの時は出さない", () => {
    const chat = chatOf(SAID);
    const context = { screen: "draft", selected: "目標 3 件" };
    const port = agentPort(chat, { context });
    port.onAgain?.("a1", { seeing: true });
    port.onAgain?.("a1", { seeing: false });
    expect(vi.mocked(chat.agent.say).mock.calls).toEqual([
      ["一覧を出して", { context }],
      ["一覧を出して", { context: { screen: "draft" } }],
    ]);
    expect(agentPort(chatOf({ messages: SAID.messages.slice(1) })).onAgain).toBeUndefined();
    expect(agentPort(chatOf(SAID, {}, { state: "nb" })).onAgain).toBeUndefined();
    const failed: TalkItem[] = [ME, { kind: "me", id: "x", text: "落ちた", failed: "切れました" }];
    expect(askedBefore([...failed, { kind: "ai", id: "r", text: "はい" }], "r"), "送れなかった言葉は数えない").toBe(
      "頼む",
    );
    expect(askedBefore([ME], "無い")).toBeNull();
  });
  it("K2060-UN-012 見ている物を × で外したら、書き直して送る時も添えない。許可の答えは、届いたかを画面に返す", async () => {
    const chat = chatOf(SAID, { answer: vi.fn(async () => false) });
    const onAnswered = vi.fn();
    const port = agentPort(chat, { context: { screen: "draft", selected: "目標 3 件" }, onAnswered });
    port.onEdit?.("m1", "直した", { seeing: false });
    expect(vi.mocked(chat.agent.say).mock.calls).toEqual([
      ["直した", { branch_from: "m1", context: { screen: "draft" } }],
    ]);
    port.onAnswer?.("ask:r", "deny");
    await vi.waitFor(() => expect(onAnswered).toHaveBeenCalledWith(false));
  });
  it("K2060-UN-013 PC がまだの間は「何から始めますか？」と話しかける案内を出さない", () => {
    const html = (chat: AgentChatModel) =>
      renderToStaticMarkup(
        createElement(
          QueryClientProvider,
          { client: new QueryClient() },
          createElement(AgentChat, { chat, opening: "どんな会社ですか" }),
        ),
      );
    const nb = html(chatOf(null, {}, { state: "nb" }));
    expect(nb).not.toContain("何から始めますか");
    expect(nb).not.toContain("どんな会社ですか");
    expect(nb).toContain("PC をつなぐと、ここで話せます");
    expect(nb).toContain("PC がまだつながっていません");
    expect(html(chatOf())).toContain("何から始めますか？");
  });
});
