"use client";
// 自分の PC の AI との会話（lib/agent.ts の Agent）を、AI と会話する 1 つの欄（components/k/talk・K-2052）の受け口に直す。
//   読む・送る・止める・許可に答える・資料を上げる口は Agent が持つまま。ここは値の形を替えるだけ。
//   使う所：はじめの設定の聞き取り（/onboard/interview）・たたき台を確かめる（/onboard/draft）
import { useEffect, useRef } from "react";
import type {
  TalkChoice,
  TalkItem,
  TalkNotice,
  TalkPhase,
  TalkPort,
  TalkStep,
  TalkTools,
  TalkUploadResult,
  TalkView,
} from "@/components/k/talk";
import { ago, duration, type Agent, type AgentChatModel, type AgentContext } from "@/lib/agent";
import { ALL_ALLOWED, MODES } from "@/lib/agent-modes";
import type { AgentMsg, Effort, Todo } from "@/lib/auth/ext";
import { QCard, alwaysLabel, detailOf, questionsOf } from "./asks";

const JST_MS = 9 * 3600_000;
const timeOf = (at: string): string => new Date(new Date(at).getTime() + JST_MS).toISOString().slice(11, 16);
const FAILED = "failed:";
const STEP: Record<Todo["status"], TalkStep["state"]> = { completed: "done", in_progress: "now", pending: "todo" };

function itemOf(m: AgentMsg): TalkItem {
  if (m.who === "me")
    return {
      kind: "me",
      id: m.id,
      text: m.text,
      time: timeOf(m.at),
      files: m.attachments?.map((a) => ({ name: a.name })),
      above: m.quote?.text ? `引用：${m.quote.text}` : undefined,
    };
  if (m.who === "ai")
    return {
      kind: "ai",
      id: m.id,
      text: m.text,
      time: timeOf(m.at),
      did: m.work ? [`${m.work.ops} つの操作`, duration(m.work.ms)].filter(Boolean).join(" ・ ") : undefined,
    };
  if (m.who === "memo") return { kind: "note", id: m.id, text: `覚えました：${m.text}` };
  return { kind: "note", id: m.id, text: m.who === "stopped" ? `ここで止まりました：${m.text}` : m.text };
}

/** 会話の並び：言葉 → 順番待ち → 送れなかった言葉 → 作業中・途中の字 → 許可の問い */
export function agentItems(agent: Agent, aiName: string): TalkItem[] {
  const s = agent.state;
  if (!s) return [];
  const waiting = s.queued ?? [];
  const jobs = new Set(waiting.filter((q) => q.kind === "job").map((q) => q.job_id));
  const said = s.messages.filter((m) => !(m.who === "me" && m.job_id && jobs.has(m.job_id))).map(itemOf);
  const queued = waiting.map((q): TalkItem => ({
    kind: "card",
    id: `queued:${q.id}`,
    node: (
      <p className="k-aitalk-note">
        順番待ち：{q.text ?? "（資料）"}{" "}
        <button type="button" className="k-aitalk-act" onClick={() => void agent.cancelQueued(q)}>
          取り消す
        </button>
      </p>
    ),
  }));
  const failed = agent.failed.map((f): TalkItem => ({
    kind: "me",
    id: `${FAILED}${f.key}`,
    text: f.text,
    failed: f.reason,
  }));
  const work = s.work;
  const live: TalkItem[] = work
    ? [
        ...(!work.partial || work.plan?.length
          ? [
              {
                kind: "work" as const,
                id: `work:${work.job_id}`,
                text: s.asking ? "あなたの答えを待っています" : (work.status ?? "考えています…"),
                steps: work.plan?.map((p) => ({ text: p.content, state: STEP[p.status] })),
                ms: work.elapsed_ms,
              },
            ]
          : []),
        ...(work.partial ? [{ kind: "ai" as const, id: `live:${work.job_id}`, text: work.partial, live: true }] : []),
      ]
    : [];
  return [...said, ...failed, ...live, ...askItem(agent, aiName), ...queued];
}

function askItem(agent: Agent, aiName: string): TalkItem[] {
  const a = agent.state?.asking;
  if (!a) return [];
  const id = `ask:${a.request_id}`;
  const qs = questionsOf(a);
  if (qs)
    return [
      {
        kind: "card",
        id,
        node: (
          <div className="kc">
            <QCard
              who={a.by ?? aiName}
              questions={qs}
              busy={agent.sending}
              onSend={(answers) => void agent.answer({ allow: true, answers })}
            />
          </div>
        ),
      },
    ];
  const what = a.summary ?? a.tool ?? "道具の実行";
  return [
    {
      kind: "ask",
      id,
      title: `${a.by ? `${a.by}から：` : ""}あなたの PC でこれを実行していいですか（${what}）`,
      detail: detailOf(a.input) || undefined,
      state: "open",
      always: alwaysLabel(a.tool),
    },
  ];
}

const phaseOf = (agent: Agent): TalkPhase => {
  if (agent.state?.work?.stopping) return "stopping";
  if (agent.sending) return "sending";
  return agent.working || agent.running ? "running" : "idle";
};

const PC_PAGE = { label: "PC の状態を見る", href: "/setup/bridge" } as const;
function noticesOf(chat: AgentChatModel): TalkNotice[] {
  const { state, bridge, agent } = chat;
  const out: TalkNotice[] = [];
  if (state === "nb")
    out.push({
      id: "pc",
      tone: "warn",
      title: "PC がまだつながっていません",
      text: "自分の AI はあなたの PC で動きます。PC をつなぐと話せます",
      act: { label: "PC をつなぐ", href: PC_PAGE.href },
    });
  if (state === "x") {
    const last = ago(bridge?.last_seen_sec);
    out.push({
      id: "asleep",
      tone: "warn",
      title: "PC が閉じているので、いまは動けません",
      text: `送った言葉は溜めておき、PC が起きたら順に片づけます${last ? `（最後の知らせは ${last}）` : ""}`,
      act: PC_PAGE,
    });
  }
  if (bridge?.health?.some((h) => h.fix === "update" && !h.ok))
    out.push({
      id: "old",
      tone: "warn",
      title: "この PC の Bridge が古いので、仕事を渡せません",
      text: "入れ直してください。送った言葉は溜めておき、入れ直した後に順に片づけます",
      act: PC_PAGE,
    });
  if (agent.state?.stopped && !agent.working)
    out.push({ id: "stopped", tone: "info", title: "止まりました", text: agent.state.stopped.reason });
  if (agent.error) out.push({ id: "error", tone: "danger", text: agent.error });
  return out;
}

function viewOf(chat: AgentChatModel): TalkView {
  if (chat.state === "loading" || chat.agent.loading) return { kind: "loading" };
  if (chat.agent.missing)
    return {
      kind: "stop",
      title: "この会話はありません",
      text: "消したか、あなたの会話ではありません",
      act: { label: "いちばん新しい会話を開く", onClick: () => chat.agent.select(null) },
    };
  return { kind: "ready" };
}

export interface AgentPortOptions {
  aiName?: string;
  /** どこで話しかけたか。見ている物を外した時は選んだ物を添えない */
  context?: AgentContext | undefined;
  /** 送った後 */
  onSaid?: (() => void) | undefined;
}

/** Agent → 受け口（描かずに試せる形） */
export function agentPort(chat: AgentChatModel, o: AgentPortOptions = {}): TalkPort {
  const { agent } = chat;
  const contextFor = (seeing: boolean): AgentContext | undefined => {
    if (!o.context || seeing) return o.context;
    const { selected: _drop, ...rest } = o.context;
    void _drop;
    return rest;
  };
  return {
    items: agentItems(agent, o.aiName ?? "自分のAI"),
    phase: phaseOf(agent),
    view: viewOf(chat),
    notices: noticesOf(chat),
    off: chat.state === "nb" ? "PC をつなぐと話せます" : undefined,
    // 動いている間に送った言葉は、次の区切りで効くか後ろに並ぶ（D-104.9）
    queues: true,
    onSend: async (text, { files, seeing }) => {
      const context = contextFor(seeing);
      const ok = await agent.say(text, {
        ...(context ? { context } : {}),
        ...(files.length ? { attachments: files.map((f) => f.id) } : {}),
      });
      if (ok) o.onSaid?.();
      // 送れなかった言葉は、会話の中に「もう一度送る」と一緒に残る（Agent.failed）。欄にも残すと 2 つになるので空にする。
      //   資料つきの時だけは欄に残す（送り直しは言葉だけなので、資料が落ちる）
      return ok || files.length === 0
        ? { ok: true }
        : { ok: false, reason: "送れませんでした。もう一度送ってください" };
    },
    onStop: () => void agent.stop(),
    onRetry: (id) => void agent.retry(id.slice(FAILED.length)),
    onEdit: (id, text) => {
      void agent.say(text, { branch_from: id, ...(o.context ? { context: o.context } : {}) });
    },
    onAnswer: (_id, a) => void agent.answer({ allow: a !== "deny", scope: a === "always" ? "always" : "once" }),
  };
}

const TOO_BIG = /大きすぎ/;
/** 資料を上げる口。大きすぎて断られた物は、置き直しても同じなので「もう一度」を出さない */
export async function agentUpload(agent: Pick<Agent, "attach">, file: File): Promise<TalkUploadResult> {
  const r = await agent.attach(file);
  if (r.id) return { ok: true, id: r.id };
  const reason = r.error ?? "上げられませんでした";
  return { ok: false, reason, retry: !TOO_BIG.test(reason) };
}

const PC_SETTING = "pc";
const EFFORT_IDS: readonly Effort[] = ["low", "medium", "high", "xhigh", "max"];

/** 許可のしかた。全部許可は、選ぶ前に何が起きるかを出して確かめる（D-104.14） */
export function modeTool(agent: Pick<Agent, "prefs" | "setPrefs">): TalkChoice {
  return {
    value: agent.prefs.mode,
    options: MODES.map((m) => ({
      id: m.id,
      label: m.label,
      note: m.desc,
      ...(m.id === ALL_ALLOWED
        ? { confirm: { title: "この会話だけ、何も聞かずに進めますか", caution: m.desc, ok: "全部許可にする" } }
        : {}),
    })),
    onPick: (id) => {
      const hit = MODES.find((m) => m.id === id);
      if (hit) agent.setPrefs({ mode: hit.id });
    },
  };
}
export interface AgentLists {
  models: readonly { id: string; label: string }[];
  efforts: readonly { id: Effort | null; label: string }[];
}
export function modelTool(agent: Pick<Agent, "prefs" | "setPrefs">, models: AgentLists["models"]): TalkChoice {
  return {
    value: agent.prefs.model ?? PC_SETTING,
    options: [{ id: PC_SETTING, label: "PC の設定のまま" }, ...models],
    onPick: (id) => agent.setPrefs({ model: id === PC_SETTING ? null : id }),
  };
}
export function effortTool(agent: Pick<Agent, "prefs" | "setPrefs">, efforts: AgentLists["efforts"]): TalkChoice {
  return {
    value: agent.prefs.effort ?? PC_SETTING,
    options: efforts.map((e) => ({ id: e.id ?? PC_SETTING, label: e.label })),
    onPick: (id) => agent.setPrefs({ effort: EFFORT_IDS.find((e) => e === id) ?? null }),
  };
}

export interface AgentTalk {
  port: TalkPort;
  tools: TalkTools;
}
/** 画面が使う入口：受け口と、使える働き（資料・声・許可・モデル・強さ・@）を 1 度に返す */
export function useAgentTalk(
  chat: AgentChatModel,
  o: AgentPortOptions & { lists: AgentLists; people?: TalkTools["people"] },
): AgentTalk {
  const { agent } = chat;
  // 前のやりとりを読めなかった後は、失敗の印を消してから、もう 1 回だけ読む
  const again = useRef(false);
  useEffect(() => {
    if (!again.current || agent.olderFailed) return;
    again.current = false;
    void agent.loadOlder();
  }, [agent, agent.olderFailed]);
  const loadOlder = () => {
    if (!agent.olderFailed) return void agent.loadOlder();
    again.current = true;
    agent.retryOlder();
  };
  return {
    port: {
      ...agentPort(chat, o),
      older: { more: agent.hasOlder, busy: agent.loadingOlder, onLoad: loadOlder },
    },
    tools: {
      attach: { upload: (f) => agentUpload(agent, f) },
      voice: true,
      mode: modeTool(agent),
      model: modelTool(agent, o.lists.models),
      effort: effortTool(agent, o.lists.efforts),
      people: o.people,
    },
  };
}
