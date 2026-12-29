// K-2052「AI と会話する欄を 1 つの共通の部品にそろえる」の単体の試験（ブラウザなし）。行 ID（K2052-UN-…）は 11_tickets/K-2052.md の表と 1 対 1。
//   決まり（components/k/talk/rules.ts）は純な計算・橋渡しは値の替え方・欄は本物の部品を字に描いて見る
import { createElement, type ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { agentItems, agentPort, agentUpload, modeTool, modelTool } from "@/components/ai/talk-port";
import { AiTalk, type TalkItem, type TalkPort, type TalkTools } from "@/components/k/talk";
import {
  TALK_MAX,
  enterDoes,
  leftOf,
  mentionAt,
  nextShown,
  pickFiles,
  putMention,
  sendable,
  spent,
  type SendInput,
} from "@/components/k/talk/rules";
import { aiTool, roomItems, roomPort, roomView, type RoomTalkInput } from "@/features/F5/room/talk-port";
import type { Agent, AgentChatModel } from "@/lib/agent";
import { ALL_ALLOWED } from "@/lib/agent-modes";

const input = (o: Partial<SendInput> = {}): SendInput => ({
  text: "頼む",
  phase: "idle",
  off: false,
  queues: false,
  files: [],
  ...o,
});
const key = (o: Partial<Parameters<typeof enterDoes>[0]> = {}) =>
  enterDoes({ key: "Enter", shift: false, mod: false, composing: false, touch: false, ...o });

describe("送れるか", () => {
  it("K2052-UN-001 空と空白だけは送れず、訳も出さない。資料だけの時は言葉を頼む", () => {
    expect(sendable(input({ text: "" }))).toEqual({ ok: false, why: null });
    expect(sendable(input({ text: " \n " }))).toEqual({ ok: false, why: null });
    expect(sendable(input({ text: "", files: [{ state: "ok" }] })).why).toContain("言葉を書くと送れます");
  });
  it("K2052-UN-002 上限ちょうどは送れ、1 字多いと何字多いかを出して送れない。残りの字数は近い時だけ", () => {
    expect(sendable(input({ text: "あ".repeat(TALK_MAX) })).ok).toBe(true);
    const over = sendable(input({ text: "あ".repeat(TALK_MAX + 1) }));
    expect(over.ok).toBe(false);
    expect(over.why).toContain("1 字多い");
    expect(leftOf("あ".repeat(TALK_MAX - 120))).toBe("残り 120 字");
    expect(leftOf("短い")).toBeNull();
  });
  // K-2060：言葉を後ろに並べられる所（queues）では、送っている間・止めている間も続きを送れる（PC が閉じて止める応えが来ない間も書ける）
  it("K2052-UN-003 queues の無い所では、送っている間・止めている間・返事の途中は送れない。queues の在る所ではどの間でも送れる", () => {
    expect(sendable(input({ phase: "sending" })).ok).toBe(false);
    expect(sendable(input({ phase: "stopping" })).ok).toBe(false);
    expect(sendable(input({ phase: "running" })).ok).toBe(false);
    for (const phase of ["sending", "stopping", "running"] as const)
      expect(sendable(input({ phase, queues: true })).ok, phase).toBe(true);
    expect(sendable(input({ off: true })).ok).toBe(false);
  });
  it("K2052-UN-004 資料を上げている途中・上げられなかった物が在る間は、訳を出して送れない", () => {
    expect(sendable(input({ files: [{ state: "up" }] })).why).toContain("上げています");
    expect(sendable(input({ files: [{ state: "error" }] })).why).toContain("外すか");
    expect(sendable(input({ files: [{ state: "ok" }] })).ok).toBe(true);
  });
});

describe("キー", () => {
  it("K2052-UN-005 Enter で送り、Shift＋Enter は改行。⌘／Ctrl＋Enter でも送る。ほかのキーは何もしない", () => {
    expect(key()).toBe("send");
    expect(key({ shift: true })).toBe("none");
    expect(key({ mod: true })).toBe("send");
    expect(key({ key: "a" })).toBe("none");
  });
  it("K2052-UN-006 変換を決める Enter では送らない。スマホの Enter は改行", () => {
    expect(key({ composing: true })).toBe("none");
    expect(key({ composing: true, mod: true })).toBe("none");
    expect(key({ touch: true })).toBe("none");
  });
});

describe("資料", () => {
  const f = (name: string, size = 100) => ({ name, size });
  it("K2052-UN-007 種類・空・大きさで断り、通った物だけを付ける。拡張子の大文字は通す", () => {
    const r = pickFiles([f("録音.mp3"), f("空.pdf", 0), f("大.pdf", 5 * 1024 * 1024), f("写真.PNG")], 0);
    expect(r.take.map((x) => x.name)).toEqual(["写真.PNG"]);
    expect(r.refused).toHaveLength(3);
    expect(r.refused[2]).toContain("4 MB まで");
  });
  it("K2052-UN-008 数は今付いている分と合わせて 5 個まで。付けていない数を出す", () => {
    const r = pickFiles([f("a.pdf"), f("b.pdf"), f("c.pdf")], 3);
    expect(r.take).toHaveLength(2);
    expect(r.refused).toEqual(["付けられるのは 5 個までです。1 個は付けていません"]);
  });
});

describe("字の細かい決まり", () => {
  it("K2052-UN-009 @ の字を読み、選んだ名前に替えてカーソルを後ろに置く", () => {
    expect(mentionAt("頼む @鈴", 5)).toBe("鈴");
    expect(mentionAt("mail@example", 12)).toBeNull();
    expect(putMention("頼む @鈴 です", 5, "鈴木（人）")).toEqual({ text: "頼む @鈴木（人）  です", pos: 10 });
  });
  it("K2052-UN-010 経った時間の字と、途中の字の進め方（必ず前へ進み、行き過ぎない）", () => {
    expect(spent(42_900)).toBe("42秒");
    expect(spent(68_000)).toBe("1分08秒");
    expect(nextShown(0, 120)).toBe(10);
    expect(nextShown(119, 120)).toBe(120);
    expect(nextShown(120, 120)).toBe(120);
  });
});

describe("分身の部屋の橋渡し", () => {
  const base: RoomTalkInput = {
    entries: [],
    mode: "idle",
    text: "",
    onText: () => undefined,
    onSend: () => undefined,
  };
  it("K2052-UN-011 会話の行を欄の行に直す。知らせの id は、上に古い行を足しても変わらない", () => {
    const tail = [
      { kind: "msg", msg: { id: "m1", who: "me", time: "9:00", body: "頼む", passed: "題名を渡しました" } },
      { kind: "sys", text: "止まりました" },
      { kind: "stream", text: "途中" },
    ] as const;
    const items = roomItems(tail);
    expect(items.map((i) => i.kind)).toEqual(["me", "note", "ai"]);
    expect(items[0]).toMatchObject({ text: "頼む", above: "題名を渡しました" });
    expect(items[2]).toMatchObject({ live: true });
    const more = roomItems([{ kind: "msg", msg: { id: "m0", who: "ai", time: "8:00", body: "前" } }, ...tail]);
    expect(more.slice(1).map((i) => i.id)).toEqual(items.map((i) => i.id));
  });
  it("K2052-UN-012 書く欄の状態を直す（作業中・止めている・PC がまだ）。PC が使える時は閉じない", () => {
    expect(roomPort({ ...base, mode: "working" }).phase).toBe("running");
    expect(roomPort({ ...base, mode: "working", stopping: true }).phase).toBe("stopping");
    // 止め終わったら、呼ぶ側の印が残っていても次を送れる
    expect(roomPort({ ...base, stopping: true }).phase).toBe("idle");
    expect(roomPort({ ...base, mode: "no-pc", offPlaceholder: "PC を開くと話せます" }).off).toBe("PC を開くと話せます");
    expect(roomPort({ ...base, offPlaceholder: "PC を開くと話せます" }).off).toBeUndefined();
  });
  it("K2052-UN-013 欄の字は画面の送る口へ、始めの例はその字で言う口へ渡す", () => {
    const onSend = vi.fn();
    const onStarter = vi.fn();
    const port = roomPort({ ...base, text: " 頼む ", onSend, onStarter });
    void port.onSend("頼む", { files: [], seeing: true });
    expect(onSend).toHaveBeenCalledTimes(1);
    void port.onSend("例の言葉", { files: [], seeing: true });
    expect(onStarter).toHaveBeenCalledWith("例の言葉", { files: [], seeing: true });
    expect(onSend).toHaveBeenCalledTimes(1);
  });
  it("K2052-UN-014 読みの様子を直す（読み中・無い・読めない）。AI の選びは使える人にだけ出す", () => {
    const o = { gone: "この会話はありません", onRetry: () => undefined };
    expect(roomView({ ...o, pending: true, status: null }).kind).toBe("loading");
    expect(roomView({ ...o, pending: false, status: null }).kind).toBe("ready");
    expect(roomView({ ...o, pending: false, status: 404 })).toEqual({ kind: "stop", title: "この会話はありません" });
    expect(roomView({ ...o, pending: false, status: 503 })).toMatchObject({ act: { label: "もう一度読む" } });
    expect(aiTool({ canPick: false, value: "claude", pick: () => undefined })).toBeUndefined();
    const pick = vi.fn();
    aiTool({ canPick: true, value: "claude", pick })?.onPick("chatgpt");
    expect(pick).toHaveBeenCalledWith("chatgpt");
  });
});

const AT = "2026-12-29T01:00:00Z";
type AgentStateOf = NonNullable<Agent["state"]>;
function chatOf(state: Partial<AgentStateOf> = {}, agent: Partial<Agent> = {}, model: Partial<AgentChatModel> = {}) {
  const a = {
    state: { conversation_id: "c1", conversation: null, messages: [], running_job_id: null, stopped: null, ...state },
    failed: [],
    prefs: { mode: "manual", model: null, effort: null },
    sending: false,
    running: false,
    working: false,
    loading: false,
    missing: false,
    error: null,
    say: vi.fn(async () => true),
    answer: vi.fn(async () => undefined),
    retry: vi.fn(async () => undefined),
    ...agent,
  } as unknown as Agent;
  return { bridge: { connected: true, live: true }, state: "n", agent: a, ...model } as unknown as AgentChatModel;
}

describe("PC の会話の橋渡し", () => {
  it("K2052-UN-015 言葉・返事・覚えた事・送れなかった言葉・途中の字を、欄の行に直す", () => {
    const { agent } = chatOf(
      {
        messages: [
          { id: "m1", who: "me", text: "頼む", at: AT },
          { id: "a1", who: "ai", text: "はい", at: AT, work: { ops: 2, ms: 6000 } },
          { id: "n1", who: "memo", text: "業種：受託", at: AT },
        ],
        work: {
          job_id: "j",
          state: "running",
          started_at: AT,
          elapsed_ms: 1000,
          status: null,
          plan: null,
          tools: [],
          partial: "途中",
          stopping: false,
          permission_mode: "manual",
        },
      },
      { failed: [{ key: "k1", text: "落ちた", reason: "回線が切れていました", conversation_id: "c1" }] },
    );
    const items = agentItems(agent, "自分のAI");
    expect(items.map((i) => i.kind)).toEqual(["me", "ai", "note", "me", "ai"]);
    expect(items[0]).toMatchObject({ time: "10:00" });
    expect(items[1]).toMatchObject({ did: "2 つの操作 ・ 6秒" });
    expect(items[3]).toMatchObject({ failed: "回線が切れていました" });
    expect(items[4]).toMatchObject({ live: true, text: "途中" });
  });
  it("K2052-UN-016 許可の問いを出し、答えを今回だけ・いつも・しないで返す", () => {
    const chat = chatOf({
      asking: { job_id: "j", request_id: "r", tool: "Bash", summary: "一覧を見る", input: { command: "ls" }, at: AT },
    });
    const port = agentPort(chat);
    expect(port.items[0]).toMatchObject({ kind: "ask", detail: "ls", state: "open", always: "このコマンド" });
    port.onAnswer?.("ask:r", "once");
    port.onAnswer?.("ask:r", "always");
    port.onAnswer?.("ask:r", "deny");
    expect(vi.mocked(chat.agent.answer).mock.calls.map(([a]) => a)).toEqual([
      { allow: true, scope: "once" },
      { allow: true, scope: "always" },
      { allow: false, scope: "once" },
    ]);
  });
  it("K2052-UN-017 送る時は資料の id と見ている物を添える。見ている物を外すと、選んだ物だけ添えない", async () => {
    const chat = chatOf();
    const port = agentPort(chat, { context: { screen: "draft", selected: "目標 3 件" } });
    await port.onSend("頼む", { files: [{ id: "f1", name: "a.pdf" }], seeing: true });
    await port.onSend("頼む", { files: [], seeing: false });
    expect(vi.mocked(chat.agent.say).mock.calls).toEqual([
      ["頼む", { context: { screen: "draft", selected: "目標 3 件" }, attachments: ["f1"] }],
      ["頼む", { context: { screen: "draft" } }],
    ]);
  });
  it("K2052-UN-018 送れなかった時、言葉だけなら会話の側に残して欄は空に、資料つきなら欄に残す", async () => {
    const port = agentPort(chatOf({}, { say: async () => false }));
    expect(await port.onSend("頼む", { files: [], seeing: true })).toEqual({ ok: true });
    expect(await port.onSend("頼む", { files: [{ id: "f", name: "a" }], seeing: true })).toMatchObject({ ok: false });
  });
  it("K2052-UN-019 PC がまだなら欄を閉じて案内を出す。閉じているだけなら溜められるので閉じない。無い会話は止める", () => {
    const nb = agentPort(chatOf({}, {}, { state: "nb" }));
    expect(nb.off).toBe("PC をつなぐと話せます");
    expect(nb.notices?.[0]?.act?.href).toBe("/setup/bridge");
    const x = agentPort(chatOf({}, {}, { state: "x" }));
    expect(x.off).toBeUndefined();
    expect(x.notices?.[0]?.id).toBe("asleep");
    expect(agentPort(chatOf({}, { missing: true })).view).toMatchObject({
      kind: "stop",
      title: "この会話はありません",
    });
  });
  it("K2052-UN-020 資料：大きすぎて断られた物は、もう一度を出さない。全部許可だけ、選ぶ前に確かめる", async () => {
    const file = new File(["x"], "a.pdf");
    const attach = (error: string | null) => ({
      attach: async () => ({ key: "k", name: "a.pdf", size: 1, id: error ? null : "f1", error }),
    });
    expect(await agentUpload(attach(null), file)).toEqual({ ok: true, id: "f1" });
    expect(await agentUpload(attach("大きすぎます"), file)).toMatchObject({ retry: false });
    expect(await agentUpload(attach("切れました"), file)).toMatchObject({ retry: true });
    const setPrefs = vi.fn();
    const prefs = { prefs: { mode: "manual" as const, model: null, effort: null }, setPrefs };
    const asks = modeTool(prefs).options.filter((o) => o.confirm);
    expect(asks.map((o) => o.id)).toEqual([ALL_ALLOWED]);
    modelTool(prefs, []).onPick("pc");
    expect(setPrefs).toHaveBeenCalledWith({ model: null });
  });
});

const PORT: TalkPort = { items: [], phase: "idle", onSend: () => undefined };
const draw = (port: Partial<TalkPort> = {}, tools: TalkTools = {}): string =>
  renderToStaticMarkup(
    createElement(AiTalk, {
      port: { ...PORT, ...port },
      tools,
      label: "AI に話す",
      start: { title: "何から始めますか", picks: ["例の言葉"] },
    }) as ReactElement,
  );
const ME: TalkItem = { kind: "me", id: "m", text: "頼む" };

describe("欄の形", () => {
  it("K2052-UN-021 使えない働きは出さない（押せない形でも並べない）。渡した働きだけ出る", () => {
    const none = draw();
    for (const t of ["許可：", "モデル：", "資料・画像を選ぶ", 'aria-label="足す"']) expect(none).not.toContain(t);
    const choice = { value: "a", options: [{ id: "a", label: "毎回聞く" }], onPick: () => undefined };
    const some = draw({}, { mode: choice, attach: { upload: async () => ({ ok: true, id: "f" }) } });
    expect(some).toContain("許可：毎回聞く");
    expect(some).toContain('aria-label="足す"');
    expect(some).not.toContain("モデル：");
  });
  it("K2052-UN-022 動いている間は同じ場所が「止める」に替わる。止めている間は押せない", () => {
    expect(draw()).toContain('data-do="send"');
    const run = draw({ phase: "running", items: [ME], onStop: () => undefined });
    expect(run).toContain('data-do="stop"');
    expect(run).not.toContain('data-do="send"');
    expect(draw({ phase: "stopping", items: [ME], onStop: () => undefined })).toMatch(/data-do="stop"[^>]*disabled/);
  });
  it("K2052-UN-023 0 件は案内と例・読めない時は訳だけ・見るだけの人には書く欄を出さない", () => {
    expect(draw()).toContain("例の言葉");
    const stop = draw({ view: { kind: "stop", title: "この会話はありません" }, items: [ME] });
    expect(stop).toContain("この会話はありません");
    expect(stop).not.toContain("<textarea");
    expect(stop).not.toContain("頼む");
    const read = draw({ readOnly: "見るだけです", items: [ME] });
    expect(read).toContain("頼む");
    expect(read).not.toContain("<textarea");
    expect(draw({ off: "PC をつなぐと話せます" })).toMatch(/<textarea[^>]*disabled/);
  });
  it("K2052-UN-024 送れなかった言葉は残り「もう一度送る」が出る。答え終えた許可の問いは 1 行になる", () => {
    const failed = draw({ items: [{ ...ME, failed: "切れました" }], onRetry: () => undefined });
    expect(failed).toContain("頼む");
    expect(failed).toContain("もう一度送る");
    const ask = { kind: "ask", id: "q", title: "消していいですか" } as const;
    const open = draw({ items: [{ ...ask, state: "open" }], onAnswer: () => undefined });
    for (const t of ["今回だけ許可", "いつも許可", "許可しない"]) expect(open).toContain(t);
    const gone = draw({ items: [{ ...ask, state: "expired" }], onAnswer: () => undefined });
    expect(gone).toContain("実行せずに止めました");
    expect(gone).not.toContain("今回だけ許可");
  });
});
