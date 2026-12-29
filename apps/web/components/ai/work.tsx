"use client";
// 作業中・使った量・ほかの会話の後ろで待っている間の言い方（D-104.8・D-104.15・D-104.16）。形は AI と会話する欄（components/k/talk）が持つ
import { isBuilt } from "@/lib/built-routes";
import type { TalkNotice } from "@/components/k/talk";
import type { AgentState, Usage, Work } from "@/lib/auth/ext";
import { ago } from "@/lib/agent";

/** いまの動きは「〇〇しています…」の一言で出す（秒数ではなく、何をしているか・2026-09-28 本人の指摘） */
const dots = (t: string) => (/[…:：]/.test(t) ? t : `${t}…`);
/** 作業の行に内部の名前（mcp__…・select:…・ToolSearch）を出さない。古い Bridge が送ってきた文もここで言い換える */
const KANAME_TOOL: Record<string, string> = {
  draft_read: "たたき台を読んでいます",
  goal_set: "たたき台に目標を置いています",
  goal_remove: "目標を外しています",
  ledger_set: "たたき台に台帳を置いています",
  ledger_remove: "台帳を外しています",
  duty_set: "たたき台に担当業務を置いています",
  duty_remove: "担当業務を外しています",
  remember: "覚えています",
  artifact_put: "成果物を渡しています",
};
export function humanStatus(t: string): string {
  if (/ToolSearch|select:mcp__/.test(t)) return "使う道具を探しています";
  const k = /mcp__kaname__([a-z_]+)/.exec(t);
  if (k) {
    const rest = t.split(/[:：]/).slice(1).join("：").trim();
    const head = KANAME_TOOL[k[1]!] ?? "Kaname に書いています";
    return rest && !/mcp__/.test(rest) ? `${head}：${rest}` : head;
  }
  return t.replace(/mcp__[a-z0-9-]+__([a-zA-Z0-9_-]+)/g, "$1");
}

/** 作業の行の字。waiting は人の答えを待っている物 */
export function workText(work: Work, waiting: "answer" | "permission" | null): string {
  if (work.stopping) return "止めています…";
  if (waiting === "answer") return "あなたの答えを待っています";
  if (waiting === "permission" || work.state === "asking") return "許可を待っています";
  return work.partial ? "返事を書いています…" : dots(humanStatus(work.status ?? "考えています"));
}
/** PC の Bridge が応答していない間は「書いています」と言い続けない（2026-09-28 実例：Bridge が止まった後も 38 分そのままだった） */
export const offlineText = (sec: number | undefined): string => {
  const last = ago(sec);
  return `PC の Bridge から応答がありません${last ? `（最後の知らせは ${last}）` : ""}。PC を開くと、止まったところから確かめます`;
};

const hhmm = (iso: string) => {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? "" : `${d.getHours()}:${String(d.getMinutes()).padStart(2, "0")}`;
};
/** 使用量（D-104.16）：枠が本人の決めた割合（K-1959・near_at。null＝知らせない・無ければ 80%）を超えたら案内、100% なら「戻るまで動けません」 */
export const USAGE_NEAR = 0.8;
const isNear = (x: { utilization: number; near_at?: number | null }): boolean =>
  x.near_at !== null && x.utilization >= (x.near_at ?? USAGE_NEAR);
export function usageNotice(usage: Usage | undefined): TalkNotice | null {
  const both = [usage?.five_hour, usage?.week];
  const hit = both.find((x) => x && x.utilization >= 1);
  const near = both.find((x) => x && isNear(x));
  const x = hit ?? near;
  if (!x) return null;
  const which = x === usage?.week ? "週" : "5 時間";
  const back = `${hhmm(x.resets_at)} に戻ります。`;
  return {
    id: hit ? "usage-limit" : "usage-near",
    tone: hit ? "warn" : "info",
    title: hit
      ? `サブスクの${which}の枠に達しました`
      : `サブスクの${which}の枠が ${Math.round(x.utilization * 100)}% です`,
    text: hit
      ? `${back}それまで自分のAI は動けません。ここで書いたことは送れます（戻ったら順に）`
      : `${back}長い作業は戻ってからの方が止まりにくいです`,
    ...(isBuilt("/account") ? { act: { label: "使用量を見る", href: "/account" } } : {}),
  };
}

/** 別の会話の仕事の後ろで待っている（本人の PC の Claude Code は一度に 1 つ）。黙って止まって見せず、どこを待っているかとそこへの道を出す */
export function laneNotice(on: AgentState["waiting_on"], open: (conversationId: string) => void): TalkNotice | null {
  if (!on) return null;
  return {
    id: "lane",
    tone: "info",
    title: on.asking ? "別の会話で、自分のAI があなたの答えを待っています" : "別の会話で、自分のAI が動いています",
    text: `${on.asking ? "そちらに答えると" : "それが終わると"}、ここに書いたことが順に動きます（${on.title}）`,
    act: { label: "その会話を開く", onClick: () => open(on.conversation_id) },
  };
}
