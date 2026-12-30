"use client";
// AI と会話する欄の下見（K-2052）の見本の相手。書いた字はこの頁の中だけで使い、どこへも送らない（口は呼ばない）。
//   返すのは本物と同じ受け口（TalkPort）と働き（TalkTools）。欄の動きは部品（components/k/talk）が持つ
import { useCallback, useEffect, useRef, useState } from "react";
import type { TalkChoice, TalkItem, TalkPhase, TalkPort, TalkSendResult, TalkTools } from "@/components/k/talk";
import { MODES, ALL_ALLOWED } from "@/lib/agent-modes";
import { longTalk, type Place, type TalkCase } from "./talk-cases";

const REPLY =
  "分かりました。次の順で進めるのはどうでしょう。\n\n1. **今日**：見積の条件を先方に確かめる\n2. **明日**：請求書の承認をもらう\n3. **金曜**：週次の報告を書く\n\n先に下書きを作っておくこともできます。どれから始めますか。";
const TOOLS_REPLY =
  "3 つの資料を読みました。期限が近い物は **更新の見積** です。明日までに条件を確かめるのがよさそうです。";
const now = (): string => new Date().toTimeString().slice(0, 5);
const wait = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));

export interface Sim {
  port: TalkPort;
  tools: TalkTools;
  clear: () => void;
}

function useChoice(first: string, options: TalkChoice["options"]): TalkChoice {
  const [value, setValue] = useState(first);
  return { value, options, onPick: setValue };
}

export function useTalkSim(place: Place, c: TalkCase): Sim {
  const seed = c.seed ?? {};
  const [items, setItems] = useState<readonly TalkItem[]>(() => [
    ...(seed.talk === "none" ? [] : seed.talk === "long" ? longTalk(41, 40) : place.talk),
    ...(seed.add ?? []),
  ]);
  const [phase, setPhase] = useState<TalkPhase>(seed.phase ?? "idle");
  const [draft, setDraft] = useState(seed.draft ?? "");
  const [older, setOlder] = useState({ more: seed.talk === "long", busy: false });
  /** 今の 1 本。止める・画面を離れると替わり、前の 1 本は続きを書かない */
  const run = useRef(0);
  const seq = useRef(0);
  const fails = useRef(c.run === "send-fails" ? 1 : 0);
  const failed = useRef(new Set<string>());
  const id = useCallback((k: string): string => `${k}-${++seq.current}`, []);
  const put = useCallback((x: TalkItem) => setItems((l) => [...l.filter((i) => i.id !== x.id), x]), []);
  const drop = useCallback((x: string) => setItems((l) => l.filter((i) => i.id !== x)), []);

  const write = useCallback(
    async (text: string, o: { did?: string; cutAt?: number } = {}) => {
      const mine = run.current;
      const key = id("a");
      const end = o.cutAt ?? text.length;
      for (let n = 14; n < end; n += 14) {
        if (run.current !== mine) return;
        put({ kind: "ai", id: key, text: text.slice(0, n), live: true });
        await wait(110);
      }
      if (run.current !== mine) return;
      put({
        kind: "ai",
        id: key,
        text: text.slice(0, end),
        time: now(),
        did: o.did,
        cut: o.cutAt ? "通信が切れたので、ここで止まりました。続きを頼めます" : undefined,
      });
      setPhase("idle");
    },
    [id, put],
  );
  const think = useCallback(
    async (steps: readonly string[] | null, ms: number, hold = false): Promise<boolean> => {
      const mine = ++run.current;
      const key = `w-${mine}`;
      setPhase("running");
      const n = steps?.length ?? 1;
      for (let i = 0; i < n; i++) {
        if (run.current !== mine) return false;
        put({
          kind: "work",
          id: key,
          text: steps?.[i] ? `${steps[i]}…` : "考えています…",
          steps: steps?.map((text, k) => ({ text, state: k < i ? "done" : k === i ? "now" : "todo" })),
          ms: i * ms,
        });
        await wait(ms);
      }
      if (hold) await wait(3_600_000);
      if (run.current !== mine) return false;
      drop(key);
      return true;
    },
    [put, drop],
  );
  const answer = useCallback(async () => {
    if (await think(null, 1400)) await write(REPLY, { did: "2 つの操作 ・ 3秒" });
  }, [think, write]);

  const send = useCallback(
    async (
      text: string,
      files: readonly { name: string; preview?: string | undefined }[] = [],
    ): Promise<TalkSendResult> => {
      setPhase("sending");
      await wait(c.run === "slow-send" ? 3000 : 350);
      const key = id("m");
      const mine = { kind: "me", id: key, text, files } as const;
      if (fails.current > 0) {
        fails.current -= 1;
        failed.current.add(key);
        put({ ...mine, failed: "通信が切れていました" });
        setPhase("idle");
        return { ok: true };
      }
      put({ ...mine, time: now() });
      void answer();
      return { ok: true };
    },
    [answer, c.run, id, put],
  );

  const ask = useCallback(async () => {
    put({ kind: "me", id: id("m"), text: "使っていない下書きを片づけて", time: now() });
    if (!(await think(null, 1200))) return;
    setPhase("running");
    put({
      kind: "ask",
      id: id("q"),
      title: "あなたの PC でこれを実行していいですか",
      detail: "rm -r ./下書き/2025",
      state: "open",
      always: "このコマンド",
    });
  }, [id, put, think]);

  // 場合ごとに、開いた後に自分で動く物
  const began = useRef(false);
  useEffect(() => {
    if (began.current) return;
    began.current = true;
    const go: Partial<Record<NonNullable<TalkCase["run"]>, () => Promise<unknown>>> = {
      work: () => think(null, 1000, true),
      "work-tools": () =>
        think(["チケットを 12 件読む", "期限の近い順に並べる", "まとめを書く"], 2600).then((ok) =>
          ok ? write(TOOLS_REPLY, { did: "3 つの操作 ・ 8秒" }) : undefined,
        ),
      write: () => {
        run.current += 1;
        setPhase("running");
        return write(`${REPLY}\n\n${REPLY}`);
      },
      "write-cut": () => {
        run.current += 1;
        setPhase("running");
        return write(REPLY, { cutAt: 62 });
      },
      ask,
      "other-window": async () => {
        await wait(3000);
        put({ kind: "me", id: id("m"), text: "（別の窓で送った言葉）請求書の件はどうなった？", time: now() });
        await answer();
      },
      fresh: async () => {
        await wait(4000);
        put({
          kind: "ai",
          id: id("a"),
          text: "頼まれていた調べ物が終わりました。期限の近い物は 2 件です。",
          time: now(),
        });
      },
    };
    void (c.run ? go[c.run]?.() : undefined);
  }, [ask, answer, c.run, id, put, think, write]);

  const again = useCallback(
    (key: string) => {
      setItems((l) =>
        l.slice(
          0,
          l.findIndex((i) => i.id === key),
        ),
      );
      void answer();
    },
    [answer],
  );
  const edit = useCallback(
    (key: string, text: string) => {
      setItems((l) =>
        l.slice(
          0,
          l.findIndex((i) => i.id === key),
        ),
      );
      void send(text);
    },
    [send],
  );
  const stop = useCallback(async () => {
    run.current += 1;
    setPhase("stopping");
    await wait(700);
    setItems((l) =>
      l
        .filter((i) => i.kind !== "work")
        .map((i) =>
          i.kind === "ai" && i.live
            ? { ...i, live: false, time: now(), cut: "あなたが止めました。ここまでの返事です" }
            : i.kind === "ask" && i.state === "open"
              ? { ...i, state: "denied" as const }
              : i,
        ),
    );
    setPhase("idle");
  }, []);
  const reply = useCallback(
    async (key: string, a: "once" | "always" | "deny") => {
      const state = a === "deny" ? ("denied" as const) : a;
      setItems((l) => l.map((i) => (i.id === key && i.kind === "ask" ? { ...i, state } : i)));
      run.current += 1;
      if (a !== "deny" && !(await think(["下書きを片づける"], 1600))) return;
      await write(
        a === "deny"
          ? "分かりました。何も消していません。残したい物があれば教えてください。"
          : "片づけました。2025 年の下書き 14 件を消しています。",
      );
    },
    [think, write],
  );

  const mode = useChoice(
    "manual",
    MODES.map((m) => ({
      id: m.id,
      label: m.label,
      note: m.desc,
      confirm:
        m.id === ALL_ALLOWED
          ? { title: "この会話だけ、何も聞かずに進めますか", caution: m.desc, ok: "全部許可にする" }
          : undefined,
    })),
  );
  const model = useChoice("std", [
    { id: "std", label: "PC の設定のまま" },
    { id: "deep", label: "よく考える", note: "むずかしい相談に。時間がかかります" },
    { id: "fast", label: "速い", note: "短い聞き物に" },
  ]);
  const effort = useChoice("std", [
    { id: "std", label: "強さ：既定" },
    { id: "low", label: "強さ：低" },
    { id: "high", label: "強さ：高" },
  ]);
  const vendor = useChoice("claude", [
    { id: "claude", label: "Claude" },
    { id: "chatgpt", label: "ChatGPT" },
  ]);
  const tried = useRef(new Set<string>());
  const [attach] = useState<NonNullable<TalkTools["attach"]>>(() => ({
    upload: async (f) => {
      await wait(c.run === "file-slow" ? 6000 : 700);
      if (c.run === "file-fail" && !tried.current.has(f.name)) {
        tried.current.add(f.name);
        return { ok: false, reason: "通信が切れて、上げられませんでした", retry: true };
      }
      return { ok: true, id: f.name };
    },
  }));

  const tools: TalkTools = place.direct
    ? {
        attach,
        voice: true,
        mode,
        model,
        effort,
        people: {
          items: [
            { name: "鈴木 一郎", label: "人" },
            { name: "佐藤 花子", label: "人" },
            { name: "見積の係", label: "AI社員" },
          ],
        },
      }
    : { attach, voice: true, ...(place.id === "room" ? { model: vendor } : {}) };

  const port: TalkPort = {
    items,
    phase,
    view: seed.view,
    notices: seed.notices,
    off: seed.off,
    readOnly: seed.readOnly,
    draft: { text: draft, onText: setDraft },
    // 送れたら欄を空にする。画面が字を持つ形（draft）でも、結果を返せば欄が始末する
    onSend: (text, extra) => send(text, extra.files),
    onStop: () => void stop(),
    // 下見の資料は手元の物なので、開く先は無い（押せる形だけを出す）
    onOpenFile: () => undefined,
    onRetry: (key) => {
      const hit = items.find((i) => i.id === key);
      if (hit?.kind !== "me") return;
      drop(key);
      void send(hit.text, hit.files);
    },
    ...(place.direct
      ? { onAgain: again, onEdit: edit, onAnswer: (key: string, a: "once" | "always" | "deny") => void reply(key, a) }
      : {}),
    older: {
      ...older,
      onLoad: () => {
        setOlder({ more: true, busy: true });
        void wait(900).then(() => {
          setItems((l) => [...longTalk(1, 40), ...l]);
          setOlder({ more: false, busy: false });
        });
      },
    },
  };
  /** 新しい会話：動いている返事を止め、まだ話していない形に戻す */
  const clear = () => {
    run.current += 1;
    setItems([]);
    setPhase("idle");
    setOlder({ more: false, busy: false });
  };
  return { port, tools, clear };
}

/** 資料の場合：本物の部品に、見本の資料を置く（人が手元から置くのと同じ合図） */
export function dropSamples(root: HTMLElement, run: TalkCase["run"]): void {
  const file = (name: string, bytes = 1200) => new File([new Uint8Array(bytes)], name);
  const lists: Partial<Record<NonNullable<TalkCase["run"]>, File[]>> = {
    "file-type": [file("録音.mp3")],
    "file-big": [file("大きい資料.pdf", 5 * 1024 * 1024)],
    "file-many": Array.from({ length: 7 }, (_, i) => file(`資料${i + 1}.pdf`)),
    "file-slow": [file("議事録.docx")],
    "file-fail": [file("見積書.pdf"), file("条件.txt")],
  };
  const files = run ? lists[run] : undefined;
  const box = root.querySelector(".k-aitalk-box");
  if (!files || !box) return;
  const dataTransfer = new DataTransfer();
  files.forEach((f) => dataTransfer.items.add(f));
  box.dispatchEvent(new DragEvent("drop", { bubbles: true, cancelable: true, dataTransfer }));
}
