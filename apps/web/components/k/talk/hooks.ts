"use client";
// AI と会話する欄（K-2052）の動き：資料を上げる・声で入力・途中の字を滑らかに・下に付いて流れる・狭い所かを見る
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type RefObject } from "react";
import type { TalkFileRule, TalkItem, TalkTools } from "./model";
import { TALK_FILES, nextShown, pickFiles, type FileState } from "./rules";

export interface TalkFile {
  key: string;
  name: string;
  size: number;
  state: FileState;
  id?: string | undefined;
  reason?: string | undefined;
  /** もう一度上げる意味が在るか */
  retry?: boolean | undefined;
  preview?: string | undefined;
}
export interface TalkFiles {
  files: readonly TalkFile[];
  refused: readonly string[];
  rule: TalkFileRule;
  add: (list: readonly File[]) => void;
  drop: (key: string) => void;
  again: (key: string) => void;
  clear: () => void;
}

/** 付けた資料：種類・大きさ・数を先に確かめ、通った物だけを上げる。上げられなかった物は残して、もう一度上げられる */
export function useTalkFiles(attach: TalkTools["attach"]): TalkFiles {
  const [files, setFiles] = useState<readonly TalkFile[]>([]);
  const [refused, setRefused] = useState<readonly string[]>([]);
  const raw = useRef(new Map<string, File>());
  const count = useRef(0);
  const seq = useRef(0);
  const urls = useRef(new Set<string>());
  const up = useRef(attach?.upload);
  up.current = attach?.upload;
  const rule = useMemo(() => ({ ...TALK_FILES, ...attach?.rule }), [attach?.rule]);
  useEffect(() => {
    const made = urls.current;
    return () => made.forEach((u) => URL.revokeObjectURL(u));
  }, []);
  const put = useCallback((key: string, next: Partial<TalkFile>) => {
    setFiles((cur) => cur.map((f) => (f.key === key ? { ...f, ...next } : f)));
  }, []);
  const send = useCallback(
    async (key: string) => {
      const file = raw.current.get(key);
      if (!file || !up.current) return;
      put(key, { state: "up", reason: undefined });
      const r = await up
        .current(file)
        .catch(() => ({ ok: false as const, reason: "上げられませんでした。もう一度上げてください", retry: true }));
      put(key, r.ok ? { state: "ok", id: r.id } : { state: "error", reason: r.reason, retry: r.retry });
    },
    [put],
  );
  const add = useCallback(
    (list: readonly File[]) => {
      const r = pickFiles(list, count.current, rule);
      setRefused(r.refused);
      const made = r.take.map((f): TalkFile => {
        const key = `f${++seq.current}`;
        raw.current.set(key, f);
        const preview = f.type.startsWith("image/") ? URL.createObjectURL(f) : undefined;
        if (preview) urls.current.add(preview);
        return { key, name: f.name, size: f.size, state: "up", preview };
      });
      count.current += made.length;
      setFiles((cur) => [...cur, ...made]);
      made.forEach((f) => void send(f.key));
    },
    [rule, send],
  );
  const drop = useCallback((key: string) => {
    if (raw.current.delete(key)) count.current -= 1;
    setRefused([]);
    setFiles((cur) => cur.filter((f) => f.key !== key));
  }, []);
  const clear = useCallback(() => {
    raw.current.clear();
    count.current = 0;
    setRefused([]);
    setFiles([]);
  }, []);
  const again = useCallback((key: string) => void send(key), [send]);
  return { files, refused, rule, add, drop, again, clear };
}

interface Speech {
  lang: string;
  interimResults: boolean;
  continuous: boolean;
  onresult: ((e: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
  onerror: ((e: { error: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
}
type SpeechMaker = new () => Speech;
function speechMaker(): SpeechMaker | null {
  if (typeof window === "undefined") return null;
  const w = window as unknown as Record<string, SpeechMaker | undefined>;
  return w["SpeechRecognition"] ?? w["webkitSpeechRecognition"] ?? null;
}

export interface TalkVoice {
  /** このブラウザで使えるか */
  can: boolean;
  on: boolean;
  /** 使えなかった訳 */
  error: string | null;
  toggle: (before: string) => void;
}
/** 声で入力：話した字を、書いてある字の後ろに足す（送らない。直してから送る） */
export function useVoice(want: boolean, onText: (text: string) => void): TalkVoice {
  const [can, setCan] = useState(false);
  const [on, setOn] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const live = useRef<Speech | null>(null);
  const put = useRef(onText);
  put.current = onText;
  useEffect(() => setCan(want && speechMaker() !== null), [want]);
  useEffect(() => () => live.current?.stop(), []);
  const toggle = useCallback((before: string) => {
    if (live.current) return live.current.stop();
    const Maker = speechMaker();
    if (!Maker) return;
    const s = new Maker();
    Object.assign(s, { lang: "ja-JP", interimResults: true, continuous: true });
    s.onresult = (e) => {
      const said = Array.from(e.results, (r) => r[0]?.transcript ?? "").join("");
      put.current(before ? `${before} ${said}` : said);
    };
    s.onerror = (e) =>
      setError(
        e.error === "not-allowed"
          ? "マイクが使えません。ブラウザの設定でマイクを許すと使えます"
          : "声を聞き取れませんでした。もう一度押してください",
      );
    s.onend = () => {
      live.current = null;
      setOn(false);
    };
    live.current = s;
    setError(null);
    setOn(true);
    s.start();
  }, []);
  return { can, on, error, toggle };
}

const calm = (): boolean =>
  typeof window === "undefined" || window.matchMedia("(prefers-reduced-motion: reduce)").matches;

/** 途中の字は、まとまって届いても少しずつ出す。動きを減らす設定の人にはそのまま出す */
export function useSmoothText(text: string, live: boolean): string {
  const [shown, setShown] = useState(live ? 0 : text.length);
  const moving = live && !calm();
  useEffect(() => {
    if (!moving || shown >= text.length) return;
    const t = window.setTimeout(() => setShown((n) => nextShown(n, text.length)), 24);
    return () => window.clearTimeout(t);
  }, [moving, shown, text.length]);
  return moving ? text.slice(0, shown) : text;
}

/** 指で使う端末か（スマホの Enter を改行にするため） */
export function useTouch(): boolean {
  const [touch, setTouch] = useState(false);
  useEffect(() => setTouch(window.matchMedia("(pointer: coarse)").matches), []);
  return touch;
}

/** 欄の幅が狭いか（窓の幅でなく置かれた所の幅。右の欄とスマホで同じ畳み方になる） */
export function useNarrow(ref: RefObject<HTMLElement | null>, below = 560): boolean {
  const [narrow, setNarrow] = useState(false);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const see = () => setNarrow(el.clientWidth > 0 && el.clientWidth < below);
    see();
    const o = new ResizeObserver(see);
    o.observe(el);
    return () => o.disconnect();
  }, [ref, below]);
  return narrow;
}

const NEAR = 48;
/** 下を見ている間は新しい字に付いて流れる。上を読んでいる間は動かさず、新しい返事が来た印だけ出す */
export function useStick(items: readonly TalkItem[]) {
  const box = useRef<HTMLDivElement>(null);
  const inner = useRef<HTMLDivElement>(null);
  const follow = useRef(true);
  const seen = useRef<{ first: string | undefined; last: string | undefined; mine: string | undefined; high: number }>({
    first: undefined,
    last: undefined,
    mine: undefined,
    high: 0,
  });
  const [away, setAway] = useState(false);
  const [fresh, setFresh] = useState(false);
  const down = useCallback(() => {
    const el = box.current;
    if (!el) return;
    el.scrollTop = el.scrollHeight;
    follow.current = true;
    setAway(false);
    setFresh(false);
  }, []);
  const onScroll = useCallback(() => {
    const el = box.current;
    if (!el) return;
    const near = el.scrollHeight - el.scrollTop - el.clientHeight < NEAR;
    follow.current = near;
    setAway(!near);
    if (near) setFresh(false);
  }, []);
  useLayoutEffect(() => {
    const el = box.current;
    if (!el) return;
    const was = seen.current;
    const first = items[0]?.id;
    const last = items.at(-1)?.id;
    const mine = items.filter((i) => i.kind === "me").at(-1)?.id;
    // 上に前のやりとりを足した：読んでいた所を動かさない
    if (was.first !== undefined && first !== was.first && last === was.last && !follow.current)
      el.scrollTop += el.scrollHeight - was.high;
    else if (follow.current || (mine !== was.mine && last !== was.last)) down();
    else if (last !== was.last) setFresh(true);
    seen.current = { first, last, mine, high: el.scrollHeight };
  }, [items, down]);
  useEffect(() => {
    const el = inner.current;
    if (!el) return;
    const o = new ResizeObserver(() => {
      if (follow.current && box.current) box.current.scrollTop = box.current.scrollHeight;
    });
    o.observe(el);
    return () => o.disconnect();
  }, []);
  return { box, inner, onScroll, down, away, fresh };
}
