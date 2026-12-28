"use client";
// 自分の設定 › AI との連携（K-1953）の読み書き：
//   getMyAiLinks（1 回読む・書いた後に読み直す）・startChatgptLink（開く URL を受ける）・finishChatgptLink（戻りの code と state を送る）・removeChatgptLink。
//   PC がつながっているか（Claude の行）は listMyDevices を 1 回読む。答えは画面の字にせず、種類で返す（出し分けは画面）
import { useCallback, useEffect, useRef, useState } from "react";
import { call } from "@/lib/api/call";

const SCREEN = "account";

export interface AiLinksView {
  /** この環境で ChatGPT と連携できるか（client ID が入っている） */
  chatgptAvailable: boolean;
  chatgpt: { state: "linked" | "waiting" | "unlinked"; linkedAt: string | null };
  /** つながっている自分の PC の名前（無ければ null） */
  pcLabel: string | null;
  pcReady: boolean;
}
export type AiLinksLoad = { state: "loading" } | { state: "error" } | { state: "ready"; view: AiLinksView };
/** 一手の結果：ok／この環境ではまだ使えない／連携を確かめられなかった／期限切れ／相手に届かない／ほかの失敗 */
export type AiLinkActResult = "ok" | "unavailable" | "refused" | "expired" | "upstream" | "failed";

interface LinkItem {
  provider?: string;
  state?: string;
  linked_at?: string | null;
}
interface DeviceItem {
  device_label?: string | null;
  state?: string;
}

async function read(): Promise<AiLinksView | null> {
  const [links, devices] = await Promise.all([
    call("getMyAiLinks", { screenId: SCREEN }),
    call("listMyDevices", { screenId: SCREEN }),
  ]);
  if (!links.ok) return null;
  const data = links.data as unknown as { available?: { chatgpt?: boolean }; items?: LinkItem[] } | null;
  const items = (data?.items ?? []).filter((i) => i.provider === "chatgpt");
  const linked = items.find((i) => i.state === "linked");
  const waiting = items.find((i) => i.state === "waiting");
  // PC の一覧が読めなくても、連携の行は出す（Claude の行は「まだ」の形）
  const pcs = devices.ok ? ((devices.data as unknown as DeviceItem[] | null) ?? []) : [];
  const live = pcs.find((d) => d.state === "live") ?? pcs[0];
  return {
    chatgptAvailable: data?.available?.chatgpt === true,
    chatgpt: linked
      ? { state: "linked", linkedAt: linked.linked_at ?? null }
      : { state: waiting ? "waiting" : "unlinked", linkedAt: null },
    pcLabel: live ? (live.device_label ?? "PC") : null,
    pcReady: pcs.length > 0,
  };
}

const resultOf = (r: { ok: boolean; status?: number }): AiLinkActResult => {
  if (r.ok) return "ok";
  if (r.status === 409) return "refused";
  if (r.status === 410) return "expired";
  if (r.status === 404) return "expired";
  if (r.status === 502) return "upstream";
  return "failed";
};

export function useAiLinks() {
  const [load, setLoad] = useState<AiLinksLoad>({ state: "loading" });
  const started = useRef(false);
  const reload = useCallback(async () => {
    try {
      const view = await read();
      setLoad(view ? { state: "ready", view } : { state: "error" });
    } catch {
      setLoad({ state: "error" });
    }
  }, []);
  useEffect(() => {
    if (started.current) return;
    started.current = true;
    void reload();
  }, [reload]);

  /** 連携を始める：開く URL を返す（開くのは画面） */
  const start = useCallback(async (): Promise<{ result: AiLinkActResult; url: string | null }> => {
    try {
      const r = await call("startChatgptLink", { screenId: SCREEN, body: {} });
      if (!r.ok) return { result: r.status === 409 ? "unavailable" : resultOf(r), url: null };
      const url = (r.data as unknown as { url?: string } | null)?.url ?? null;
      return { result: url ? "ok" : "failed", url };
    } catch {
      return { result: "failed", url: null };
    }
  }, []);
  /** 許した後の戻りを送る */
  const finish = useCallback(
    async (code: string, state: string): Promise<AiLinkActResult> => {
      try {
        const r = await call("finishChatgptLink", { screenId: SCREEN, body: { code, state } });
        await reload();
        return resultOf(r);
      } catch {
        return "failed";
      }
    },
    [reload],
  );
  const remove = useCallback(async (): Promise<AiLinkActResult> => {
    try {
      const r = await call("removeChatgptLink", { screenId: SCREEN });
      await reload();
      // もう外れていた（404）は、外れた扱い
      return r.ok || r.status === 404 ? "ok" : "failed";
    } catch {
      return "failed";
    }
  }, [reload]);
  return { load, reload, start, finish, remove };
}
