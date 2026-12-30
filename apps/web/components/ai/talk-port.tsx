"use client";
// 自分の PC の AI との会話（lib/agent.ts の Agent）を、AI と会話する 1 つの欄（components/k/talk・K-2052）の受け口に直す。
//   読む・送る・止める・許可に答える・資料を上げる口は Agent が持つまま。ここは値の形を替えるだけ。
//   使う所：agent-chat.tsx（はじめの設定の聞き取り・たたき台を確かめる・右パネル）
import { useEffect, useRef, type ReactNode } from "react";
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
import type { TalkFileRule } from "@/components/k/talk";
import { TALK_FILES, askedBefore } from "@/components/k/talk/rules";
import { ago, duration, type Agent, type AgentChatModel, type AgentContext } from "@/lib/agent";
import { ALL_ALLOWED, MODES } from "@/lib/agent-modes";
import { readFileRule } from "@/lib/attachments";
import type { AgentMsg, Effort, Todo } from "@/lib/auth/ext";
import { QCard, alwaysLabel, detailOf, questionsOf } from "./asks";
import { BrowserFix, isBrowserOffNotice } from "./browser-fix";
import { laneNotice, offlineText, usageNotice, workText } from "./work";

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
      did: m.work
        ? [m.work.ops > 0 ? `${m.work.ops} つの操作` : "", duration(m.work.ms)].filter(Boolean).join(" ・ ")
        : undefined,
    };
  if (m.who === "memo") return { kind: "note", id: m.id, text: `覚えました：${m.text}` };
  // AI がブラウザを使えなかった（D-119.4）。理由と、その場でやる一手（D-120）
  if (m.who === "note" && isBrowserOffNotice(m.text))
    return {
      kind: "card",
      id: m.id,
      node: (
        <div className="kc">
          <div className="stopline" role="status" data-notice="browser-off">
            <div>
              {m.text}
              <BrowserFix />
            </div>
          </div>
        </div>
      ),
    };
  return { kind: "note", id: m.id, text: m.who === "stopped" ? `ここで止まりました：${m.text}` : m.text };
}

/** 画面が並びに足す物 */
export interface AgentItemExtra {
  /** 返事の下に置く物（成果物の札など）。last はいちばん新しい返事 */
  under?: ((m: AgentMsg, last: boolean) => ReactNode) | undefined;
  /** PC が応答していない間、最後の知らせから何秒か */
  offlineSec?: number | undefined;
  /** PC が応答していない */
  offline?: boolean | undefined;
  /** 許可の問いに答えた回数。答えが届かずに問いが残ったら、もう一度押せる形に戻す */
  tries?: number | undefined;
}
const FAILED_ACT = "failed-act:";

/** 会話の並び：言葉 → 順番待ち → 送れなかった言葉 → 作業中・途中の字 → 許可の問い */
export function agentItems(agent: Agent, aiName: string, extra: AgentItemExtra = {}): TalkItem[] {
  const s = agent.state;
  if (!s) return [];
  const waiting = s.queued ?? [];
  const jobs = new Set(waiting.filter((q) => q.kind === "job").map((q) => q.job_id));
  const shown = s.messages.filter((m) => !(m.who === "me" && m.job_id && jobs.has(m.job_id)));
  const lastReply = shown.filter((m) => m.who === "ai").at(-1)?.id;
  const said = shown.flatMap((m): TalkItem[] =>
    m.who === "ai" && extra.under
      ? [itemOf(m), { kind: "card", id: `under:${m.id}`, node: extra.under(m, m.id === lastReply) }]
      : [itemOf(m)],
  );
  const queued = waiting.map((q): TalkItem => ({
    kind: "card",
    id: `queued:${q.id}`,
    node: (
      <p className="k-agent-queued" data-queued={q.kind}>
        <span>
          順番待ち：{q.text ?? "（文なし）"} ・{" "}
          {q.kind === "steer"
            ? "次の区切りで伝えます"
            : s.waiting_on
              ? "別の会話の作業が終わったら"
              : "今の作業が終わったら"}
        </span>
        <button
          type="button"
          className="k-aitalk-act"
          aria-label={`「${q.text ?? ""}」を取り消す`}
          onClick={() => void agent.cancelQueued(q)}
        >
          取り消す
        </button>
      </p>
    ),
  }));
  const failed = agent.failed.flatMap((f): TalkItem[] => [
    { kind: "me", id: `${FAILED}${f.key}`, text: f.text, failed: f.reason },
    ...(extra.under
      ? [
          {
            kind: "card" as const,
            id: `${FAILED_ACT}${f.key}`,
            node: (
              <div className="k-agent-under" data-side="me">
                <button
                  type="button"
                  className="k-aitalk-act"
                  aria-label={`送れなかった「${f.text}」を消す`}
                  onClick={() => agent.dismissFailed(f.key)}
                >
                  消す
                </button>
              </div>
            ),
          },
        ]
      : []),
  ]);
  const work = s.work;
  const waits = s.asking ? (questionsOf(s.asking) ? "answer" : "permission") : null;
  const live: TalkItem[] = work
    ? [
        ...(extra.offline
          ? [{ kind: "note" as const, id: `offline:${work.job_id}`, text: offlineText(extra.offlineSec) }]
          : []),
        ...(!extra.offline && (!work.partial || work.plan?.length)
          ? [
              {
                kind: "work" as const,
                id: `work:${work.job_id}`,
                text: workText(work, waits),
                steps: work.plan?.map((p) => ({ text: p.content, state: STEP[p.status] })),
                ms: work.elapsed_ms,
              },
            ]
          : []),
        ...(work.partial ? [{ kind: "ai" as const, id: `live:${work.job_id}`, text: work.partial, live: true }] : []),
      ]
    : [];
  return [...said, ...failed, ...live, ...askItem(agent, aiName, extra.tries ?? 0), ...queued];
}

function askItem(agent: Agent, aiName: string, tries: number): TalkItem[] {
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
      id: tries ? `${id}:${tries}` : id,
      title: `${a.by ? `${a.by}から：` : ""}あなたの PC でこれを実行していいですか（${what}）`,
      detail: detailOf(a.input) || undefined,
      state: "open",
      always: alwaysLabel(a.tool),
    },
  ];
}

const phaseOf = (agent: Agent): TalkPhase => {
  if (agent.state?.work?.stopping) return "stopping";
  // 動いている間は、続きを送っている途中でも止められる
  if (agent.working || agent.running) return "running";
  return agent.sending ? "sending" : "idle";
};

/** PC の様子を 1 度も読めていない。「つながっていない」とは言えない */
const bridgeUnread = (chat: AgentChatModel): boolean => chat.readFailed === true && chat.bridge === null;
const PC_PAGE = { label: "PC の状態を見る", href: "/setup/bridge" } as const;
function noticesOf(chat: AgentChatModel): TalkNotice[] {
  const { state, bridge, agent } = chat;
  const out: TalkNotice[] = [];
  if (state === "nb" && !bridgeUnread(chat))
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
  // 訳は会話の行に残っているので、ここは続け方だけ（D-104.15）。行がまだ無い時だけ訳も出す
  if (agent.state?.stopped && !agent.working) {
    const told = agent.state.messages.some((m) => m.who === "stopped" && m.text === agent.state?.stopped?.reason);
    out.push({
      id: "stopped",
      tone: "info",
      title: told ? "ここで止まりました" : `ここで止まりました：${agent.state.stopped.reason}`,
      text: "続けるなら「続けて」、ほかのことならそのまま書いてください。勝手には動き出しません",
    });
  }
  const usage = usageNotice(agent.state?.usage);
  if (usage) out.push(usage);
  const lane = laneNotice(agent.state?.waiting_on, (id) => agent.select(id));
  if (lane) out.push(lane);
  // 手元の会話は消さずに、新しくできていない事だけを知らせる
  if (agent.readFailed && agent.state)
    out.push({
      id: "reread",
      tone: "warn",
      title: "会話を読み直せませんでした",
      text: "いま出ているのは、前に読んだ分です",
      act: { label: "もう一度読む", onClick: () => void agent.reread() },
    });
  if (agent.error) out.push({ id: "error", tone: "danger", text: agent.error });
  return out;
}

function viewOf(chat: AgentChatModel): TalkView {
  if (chat.state === "loading" || chat.agent.loading) return { kind: "loading" };
  if (bridgeUnread(chat))
    return {
      kind: "stop",
      title: "PC の様子を読めませんでした",
      text: "回線を確かめて、もう一度読んでください",
      act: { label: "もう一度読む", onClick: chat.refetch },
    };
  if (chat.agent.readFailed && !chat.agent.state)
    return {
      kind: "stop",
      title: "会話を読めませんでした",
      text: "会話は消えていません。回線を確かめて、もう一度読んでください",
      act: { label: "もう一度読む", onClick: () => void chat.agent.reread() },
    };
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
  /** 見ている物を × で外した時：selected＝選んだ物だけ添えない（既定）・all＝どこで話しかけたかも添えない */
  unsee?: "selected" | "all" | undefined;
  /** 引用して続ける（次の 1 回だけ添える） */
  quote?: { text: string; message_id: string | null } | null | undefined;
  /** 送り始めに引用を外す。返す関数は、送れずに欄へ戻した時に引用も戻す */
  takeQuote?: (() => () => void) | undefined;
  /** 許可の答えに添える一言 */
  note?: string | undefined;
  /** 答えた後。届いたかを渡す（届いた時だけ一言の欄を空にする） */
  onAnswered?: ((ok: boolean) => void) | undefined;
  /** 聞くことだけの人（§26）：書き直しと許可の選びを出さない */
  askOnly?: boolean | undefined;
  under?: AgentItemExtra["under"];
  tries?: AgentItemExtra["tries"];
}
const offOf = (chat: AgentChatModel): string | undefined => {
  if (chat.state === "nb") return "PC をつなぐと話せます";
  // つながりが分かる前に書いた字は、行き先が決まっていないので受けない
  return chat.state === "loading" ? "つながりを確かめています" : undefined;
};

/** Agent → 受け口（描かずに試せる形） */
export function agentPort(chat: AgentChatModel, o: AgentPortOptions = {}): TalkPort {
  const { agent } = chat;
  const contextFor = (seeing: boolean): AgentContext | undefined => {
    if (!o.context || seeing) return o.context;
    if (o.unsee === "all") return undefined;
    const { selected: _drop, ...rest } = o.context;
    void _drop;
    return rest;
  };
  const items = agentItems(agent, o.aiName ?? "自分のAI", {
    under: o.under,
    offline: chat.state === "x",
    offlineSec: chat.bridge?.last_seen_sec,
    tries: o.tries,
  });
  const lastReply = items.filter((i) => i.kind === "ai" && !i.live).at(-1);
  const canAgain = offOf(chat) === undefined && !!lastReply && askedBefore(items, lastReply.id) !== null;
  return {
    items,
    phase: phaseOf(agent),
    view: viewOf(chat),
    notices: noticesOf(chat),
    off: offOf(chat),
    // 動いている間に送った言葉は、次の区切りで効くか後ろに並ぶ（D-104.9）
    queues: true,
    onSend: async (text, { files, seeing }) => {
      const context = contextFor(seeing);
      const quoteBack = o.takeQuote?.();
      const ok = await agent.say(text, {
        ...(context ? { context } : {}),
        ...(files.length ? { attachments: files.map((f) => f.id) } : {}),
        ...(o.quote ? { quote: o.quote } : {}),
      });
      if (ok) o.onSaid?.();
      // 送れなかった言葉は、会話の中に「もう一度送る」と一緒に残る（Agent.failed）。欄にも残すと 2 つになるので空にする。
      //   資料つきの時だけは欄に残す（送り直しは言葉だけなので、資料が落ちる）
      if (ok || files.length === 0) return { ok: true };
      quoteBack?.();
      return { ok: false, reason: "送れませんでした。字と資料は残っています。もう一度送ってください" };
    },
    // もう一度：その返事の前の自分の言葉を、同じ言葉でもう一度言う
    onAgain: canAgain
      ? (id, { seeing }) => {
          const text = askedBefore(items, id);
          if (text === null) return;
          const context = contextFor(seeing);
          void agent.say(text, context ? { context } : {}).then((ok) => {
            if (ok) o.onSaid?.();
          });
        }
      : undefined,
    onStop: () => void agent.stop(),
    onRetry: (id) => void agent.retry(id.slice(FAILED.length)),
    // 直して送り直す：その言葉の時点から新しい会話になる（元の会話は残る・D-104.17）
    onEdit: o.askOnly
      ? undefined
      : (id, text, { seeing }) => {
          const context = contextFor(seeing);
          // 引用は元の会話の返事に結ばれているので、新しい会話へは持ち越さない
          o.takeQuote?.();
          void agent.say(text, { branch_from: id, ...(context ? { context } : {}) }).then((ok) => {
            if (ok) o.onSaid?.();
          });
        },
    onAnswer: (_id, a) => {
      void agent
        .answer({
          allow: a !== "deny",
          scope: a === "always" ? "always" : "once",
          ...(o.note?.trim() ? { note: o.note.trim() } : {}),
        })
        .then((ok) => o.onAnswered?.(ok));
    },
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

/** 会社の決まり（K-2066）と、PC の会話の置き場が受ける大きさ・数の、小さい方。
 *  決まりを読めない時（はじめの設定の途中など）は、置き場の決まりだけで付けられる */
export async function agentRule(): Promise<Partial<TalkFileRule>> {
  const r = await readFileRule("clone-chat");
  if (!r) return {};
  return {
    blocked: r.blocked,
    maxBytes: Math.min(r.maxBytes, TALK_FILES.maxBytes),
    maxCount: Math.min(r.maxCount, TALK_FILES.maxCount),
  };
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
  /** この PC の Claude Code がふだん使うモデルの名前 */
  using?: string;
}
/** using はこの PC の Claude Code がふだん使うモデルの名前 */
export function modelTool(
  agent: Pick<Agent, "prefs" | "setPrefs">,
  models: AgentLists["models"],
  using = "",
): TalkChoice {
  return {
    value: agent.prefs.model ?? PC_SETTING,
    options: [{ id: PC_SETTING, label: using ? `PC の設定（${using}）` : "PC の設定のまま" }, ...models],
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
      older: {
        more: agent.hasOlder,
        busy: agent.loadingOlder,
        failed: agent.olderFailed,
        onLoad: loadOlder,
      },
    },
    tools: {
      attach: { readRule: agentRule, upload: (f) => agentUpload(agent, f) },
      voice: true,
      mode: o.askOnly ? undefined : modeTool(agent),
      model: modelTool(agent, o.lists.models, o.lists.using),
      effort: effortTool(agent, o.lists.efforts),
      people: o.people,
    },
  };
}
