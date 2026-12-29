"use client";
// AI と会話する欄（K-2052）の動き：資料を上げる・声で入力・途中の字を滑らかに・下に付いて流れる・狭い所かを見る
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type RefObject } from "react";
import type { TalkFileRule, TalkItem, TalkOlder, TalkTools } from "./model";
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
  /** 送る資料を欄から外す。返す関数に、送れたか（true＝手放す・false＝元に戻す）を渡す */
  take: (list: readonly TalkFile[]) => (sent: boolean) => void;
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
  // 送れたか分かるまで数は減らさない（戻した時に上限を超えないため）
  const take = useCallback((list: readonly TalkFile[]) => {
    const keys = new Set(list.map((f) => f.key));
    setRefused([]);
    setFiles((cur) => cur.filter((f) => !keys.has(f.key)));
    return (sent: boolean) => {
      if (!sent) return setFiles((cur) => [...list, ...cur]);
      for (const k of keys) if (raw.current.delete(k)) count.current -= 1;
    };
  }, []);
  const again = useCallback((key: string) => void send(key), [send]);
  return { files, refused, rule, add, drop, again, take };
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
  /** 送る時に終える。後から届く聞き取りの字は捨てる（空にした欄へ戻さない） */
  stop: () => void;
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
      if (live.current !== s) return;
      live.current = null;
      setOn(false);
    };
    live.current = s;
    setError(null);
    setOn(true);
    s.start();
  }, []);
  const stop = useCallback(() => {
    const s = live.current;
    if (!s) return;
    live.current = null;
    s.onresult = null;
    s.stop();
    setOn(false);
  }, []);
  return { can, on, error, toggle, stop };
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
/** 上の端とみなす所 */
const EDGE = 8;

/** 見えている言葉の行と、その位置。日付や知らせの行は、上に古い行を足すと id が替わるので使わない */
interface Spot {
  id: string;
  top: number;
}
const SAID = '.k-aitalk-rows > :is([data-kind="me"], [data-kind="ai"], [data-kind="ask"], [data-kind="card"])';
function spotsOf(box: HTMLElement): Spot[] {
  const top = box.getBoundingClientRect().top;
  const out: Spot[] = [];
  for (const li of box.querySelectorAll<HTMLElement>(SAID)) {
    const r = li.getBoundingClientRect();
    if (r.top >= top + box.clientHeight) break;
    if (r.bottom > top) out.push({ id: li.dataset["row"] ?? "", top: r.top });
  }
  return out;
}
/** 控えた行が元の位置に来るように送る（動いていなければ何もしない） */
function keepSpot(box: HTMLElement, spots: readonly Spot[]): void {
  for (const s of spots) {
    const li = box.querySelector(`.k-aitalk-rows > [data-row="${CSS.escape(s.id)}"]`);
    if (!li) continue;
    box.scrollTop += li.getBoundingClientRect().top - s.top;
    return;
  }
}
/** 書き終えた言葉の id（書いている途中の返事は、終わると id が替わる） */
const saidIds = (items: readonly TalkItem[]): string[] =>
  items.flatMap((i) => (i.kind === "me" || (i.kind === "ai" && !i.live) ? [i.id] : []));

/** 下を見ている間は新しい字に付いて流れる。上を読んでいる間は動かさず、新しい返事が来た印だけ出す。
 *  人が上の端まで送ったら前のやりとりを読む（開いただけ・字が増えただけでは読まない）。読んだ後も、見ていた行は動かない */
export function useStick(items: readonly TalkItem[], older?: TalkOlder) {
  const box = useRef<HTMLDivElement>(null);
  const inner = useRef<HTMLDivElement>(null);
  const follow = useRef(true);
  /** 人が上へ送っている */
  const up = useRef(false);
  const drawn = useRef(items);
  const spots = useRef<readonly Spot[]>([]);
  const seen = useRef<{ said: ReadonlySet<string>; last: string | undefined; mine: string | undefined }>({
    said: new Set(),
    last: undefined,
    mine: undefined,
  });
  /** この部品が最後に置いた位置。違っていれば人が送っている（指を離した後の慣性は、送りの知らせだけが届く） */
  const put = useRef(0);
  const load = useRef<(() => void) | null>(null);
  load.current = older?.more && !older.busy && !older.failed ? older.onLoad : null;
  const [away, setAway] = useState(false);
  const [fresh, setFresh] = useState(false);
  // 行が替わる直前の位置を控える（描いた後では、もう動いている）
  if (items !== drawn.current && box.current && !follow.current) spots.current = spotsOf(box.current);

  const down = useCallback(() => {
    const el = box.current;
    if (!el) return;
    el.scrollTop = el.scrollHeight;
    follow.current = true;
    up.current = false;
    spots.current = [];
    setAway(false);
    setFresh(false);
  }, []);
  const readOlder = useCallback(() => {
    if (!up.current || !box.current || box.current.scrollTop > EDGE) return;
    up.current = false;
    load.current?.();
  }, []);
  const onScroll = useCallback(() => {
    const el = box.current;
    if (!el) return;
    const near = el.scrollHeight - el.scrollTop - el.clientHeight < NEAR;
    follow.current = near;
    setAway(!near);
    if (near) setFresh(false);
    // 慣性で動いている間に古い位置へ引き戻さないよう、控えを今の位置に取り直す
    if (spots.current.length > 0 && Math.abs(el.scrollTop - put.current) > 1) {
      spots.current = spotsOf(el);
      put.current = el.scrollTop;
    }
    readOlder();
  }, [readOlder]);
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    let y = 0;
    // 人が送り始めたら、控えた位置に戻すのをやめる
    const moved = (upward: boolean) => {
      up.current = upward;
      spots.current = [];
      readOlder();
    };
    const wheel = (e: WheelEvent) => moved(e.deltaY < 0);
    const touch = (e: TouchEvent) => void (y = e.touches[0]?.clientY ?? 0);
    const drag = (e: TouchEvent) => {
      const now = e.touches[0]?.clientY ?? y;
      if (now !== y) moved(now > y);
      y = now;
    };
    const key = (e: KeyboardEvent) => {
      if (e.target !== el) return;
      if (["PageUp", "ArrowUp", "Home"].includes(e.key)) moved(true);
      else if (["PageDown", "ArrowDown", "End", " "].includes(e.key)) moved(false);
    };
    // 送りの棒をつかんで動かす間（押しただけでは読まない）
    const grab = (e: PointerEvent) => {
      if (e.pointerType !== "mouse" || e.target !== el) return;
      up.current = true;
      spots.current = [];
    };
    const release = (e: PointerEvent) => {
      if (e.pointerType === "mouse") up.current = false;
    };
    const quiet = { passive: true } as const;
    el.addEventListener("wheel", wheel, quiet);
    el.addEventListener("touchstart", touch, quiet);
    el.addEventListener("touchmove", drag, quiet);
    el.addEventListener("keydown", key);
    el.addEventListener("pointerdown", grab);
    window.addEventListener("pointerup", release);
    return () => {
      el.removeEventListener("wheel", wheel);
      el.removeEventListener("touchstart", touch);
      el.removeEventListener("touchmove", drag);
      el.removeEventListener("keydown", key);
      el.removeEventListener("pointerdown", grab);
      window.removeEventListener("pointerup", release);
    };
  }, [readOlder]);
  useLayoutEffect(() => {
    const el = box.current;
    if (!el) return;
    drawn.current = items;
    const was = seen.current;
    const said = saidIds(items);
    const last = items.at(-1)?.id;
    const mine = items.filter((i) => i.kind === "me").at(-1)?.id;
    // 前の言葉が 1 つも残っていない＝別の会話を開いた
    const swapped = said.length > 0 && !said.some((id) => was.said.has(id));
    if (swapped || follow.current || (mine !== was.mine && last !== was.last)) down();
    else {
      keepSpot(el, spots.current);
      put.current = el.scrollTop;
      if (last !== was.last) setFresh(true);
    }
    seen.current = { said: new Set(said), last, mine };
  }, [items, down]);
  useEffect(() => {
    const el = inner.current;
    const flow = box.current;
    if (!el || !flow) return;
    // 行の高さは描いてから決まる（画面の外の行は後から）。付いて流れる間は下に、読んでいる間は見ていた行に合わせ直す
    const o = new ResizeObserver(() => {
      if (!box.current) return;
      if (follow.current) box.current.scrollTop = box.current.scrollHeight;
      else {
        keepSpot(box.current, spots.current);
        put.current = box.current.scrollTop;
      }
    });
    o.observe(el);
    // 書く欄が伸びた・画面の字盤が出た時は流れの箱が縮む。付いて流れる間は、最後の行を見せたままにする
    o.observe(flow);
    return () => o.disconnect();
  }, []);
  return { box, inner, onScroll, down, away, fresh };
}
