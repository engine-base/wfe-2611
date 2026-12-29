"use client";
// どこでも開ける AI の右のパネル（K-2061・本人の言葉 2026-12-29）。引き金はサブヘッダー（画面の見出しの帯）の右端に 1 つだけで、
//   どの画面でも同じ所に在る（本人の直し 2026-12-29 15:42）。帯の部品が AiDockSlot を置き、帯の無かった画面は SubBar を足す。開いている間は、同じ所にパネルの頭と × が来る
//   1024 以上：本文の右に並ぶ（本文は縮む）。開け閉めを覚え、画面を移っても開いたまま
//   768〜1023：本文の上に右から重なる。767 以下：上の帯と下のタブの間を全部使う。どちらも最初は閉じ、画面を移ると閉じる
//   会話そのものは受け取った中身（body）が持つ。初めて開くまでは描かず（口を読まない）、開いた後は閉じている間も描いたままにし、書きかけと読んでいた所を残す
//   画面が足す物（チケットの「やり取り」・作る画面の会話）は ai-dock-fill.tsx が置き場（host）へ描く
import { Bot, Maximize2, SquarePen, X } from "lucide-react";
import type { Route } from "next";
import Link from "next/link";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  type Dispatch,
  type ReactNode,
  type RefObject,
  type SetStateAction,
} from "react";
import "./ai-dock.css";

/** 画面が右のパネルに足すタブ（チケットの詳細の「やり取り」） */
export interface DockTab {
  label: string;
  count?: number;
  body: ReactNode;
}
export interface ShellAi {
  /** 「高本のAI」 */
  name: string;
  /** 会話の欄（components/k/talk の AiTalk） */
  body: ReactNode;
  tab?: DockTab;
  /** 新しい会話を始める */
  onNew?: () => void;
  /** 同じ会話を広い画面で開く道 */
  href?: string;
  /** この画面の本文が会話そのもの。パネルは出さず、引き金は書く欄へ移るだけ */
  here?: boolean;
  /** 最初から開く・閉じる（下絵用） */
  defaultOpen?: boolean;
}

/** 画面が開いている間だけパネルに足す物（ai-dock-fill.tsx）。中身は置き場（host）へ画面の側から描く */
export type DockFill =
  /** もう 1 つのタブ（チケットの詳細の「やり取り」） */
  | { kind: "tab"; label: string; count?: number }
  /** 会話の欄の代わり（作る画面の「作る会話」） */
  | { kind: "own" };

const DOCK_ID = "k-ai-dock";
const OPEN_KEY = "k-shell-ai";
/** タブのある画面で最後に選んだタブ */
const TAB_KEY = "k-shell-ai-tab";
/** 横に並べる幅 */
const BESIDE = "(min-width: 1024px)";
/** 何も覚えていない時に開いておく幅：左のバー 216・パネル 380 を引いて本文が 720 を保てる */
const ROOMY = "(min-width: 1320px)";
const PHONE = "(max-width: 767px)";

const kept = (key: string): string | null => {
  try {
    return window.localStorage.getItem(key);
  } catch {
    return null; // 保存が使えないブラウザでは覚えないだけ
  }
};
const read = (): boolean | null => {
  const v = kept(OPEN_KEY);
  return v === null ? null : v === "1";
};
const keep = (key: string, v: string): void => {
  try {
    window.localStorage.setItem(key, v);
  } catch {
    // 保存が使えないブラウザでも開け閉めはできる
  }
};
const write = (v: boolean): void => keep(OPEN_KEY, v ? "1" : "0");

type Tab = "ai" | "more";

export interface AiDockState {
  open: boolean;
  /** スマホで全面に出ている（下の本文は触れない） */
  covers: boolean;
  tab: Tab;
  onTab: (tab: Tab) => void;
  /** 画面の中のボタンから開く（開け閉めの覚えは変えない） */
  show: (tab: Tab) => void;
  /** 画面の都合で閉じる（覚えも焦点も変えない） */
  hide: () => void;
  /** 1 度でも開いたか（開くまでは中身を描かない＝口を読まない） */
  seen: boolean;
  fill: DockFill | null;
  setFill: Dispatch<SetStateAction<DockFill | null>>;
  host: HTMLElement | null;
  setHost: (el: HTMLElement | null) => void;
  toggle: () => void;
  close: () => void;
  /** 重なっている幅だけ閉じる（下のタブを押した時） */
  leave: () => void;
  trigger: RefObject<HTMLButtonElement | null>;
  panel: RefObject<HTMLElement | null>;
}

export function useAiDock(ai: ShellAi | undefined, path: string): AiDockState {
  const [open, setOpen] = useState(ai?.defaultOpen ?? false);
  const [beside, setBeside] = useState(true);
  const [phone, setPhone] = useState(false);
  const [tab, setTab] = useState<Tab>("ai");
  const [fill, setFill] = useState<DockFill | null>(null);
  const [host, setHost] = useState<HTMLElement | null>(null);
  /** 画面の側が、この画面で開いてと言ったタブ（覚えより先） */
  const asked = useRef<Tab | null>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const panel = useRef<HTMLElement>(null);
  const first = useRef(ai?.defaultOpen);
  useEffect(() => {
    const [side, small] = [window.matchMedia(BESIDE), window.matchMedia(PHONE)];
    const fit = () => {
      setBeside(side.matches);
      setPhone(small.matches);
      setOpen(
        first.current ?? (asked.current !== null || (side.matches && (read() ?? window.matchMedia(ROOMY).matches))),
      );
      first.current = undefined;
    };
    const resize = () => setPhone(small.matches);
    fit();
    side.addEventListener("change", fit);
    small.addEventListener("change", resize);
    return () => {
      side.removeEventListener("change", fit);
      small.removeEventListener("change", resize);
    };
  }, []);
  // 重なっている幅で画面を移ったら閉じる（移った先が隠れたままにならない）。横に並ぶ幅では開いたまま
  const [openedAt, setOpenedAt] = useState(path);
  if (openedAt !== path) {
    setOpenedAt(path);
    setTab("ai");
    if (!beside) setOpen(false);
  }
  useEffect(() => {
    return () => {
      asked.current = null;
    };
  }, [path]);
  const tabbed = fill?.kind === "tab";
  useEffect(() => {
    if (tabbed && asked.current === null && kept(TAB_KEY) === "more") setTab("more");
  }, [tabbed, path]);
  const here = ai?.here === true;
  const show = useCallback((next: Tab) => {
    asked.current = next;
    setTab(next);
    setOpen(true);
  }, []);
  const hide = useCallback(() => setOpen(false), []);
  const shown = open && !here && ai !== undefined;
  const [seen, setSeen] = useState(shown);
  if (shown && !seen) setSeen(true);
  const close = useCallback(() => {
    setOpen(false);
    if (beside) write(false);
    requestAnimationFrame(() => trigger.current?.focus());
  }, [beside]);
  const toggle = () => {
    if (here) {
      document.querySelector<HTMLElement>("#k-main .k-aitalk textarea:not(:disabled)")?.focus();
      return;
    }
    if (open) {
      close();
      return;
    }
    setOpen(true);
    setTab("ai");
    if (beside) write(true);
    // スマホは鍵盤がいきなり出て会話を隠すので、書く欄でなくパネルへ移す
    requestAnimationFrame(() => {
      const box = phone ? null : panel.current?.querySelector<HTMLElement>(".k-aitalk textarea:not(:disabled)");
      (box ?? panel.current)?.focus();
    });
  };
  // Esc で閉じるのは重なっている幅だけ。中の小窓・候補が先に使った Esc と、変換をやめる Esc では閉じない
  const floats = open && !beside && !here;
  useEffect(() => {
    if (!floats) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape" || e.defaultPrevented || e.isComposing || e.keyCode === 229) return;
      if (panel.current?.contains(document.activeElement)) close();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [floats, close]);
  return {
    open: shown,
    covers: floats && phone && ai !== undefined,
    tab,
    onTab: (next) => {
      setTab(next);
      keep(TAB_KEY, next);
    },
    show,
    hide,
    seen,
    fill,
    setFill,
    host,
    setHost,
    toggle,
    close,
    leave: () => {
      if (!beside) setOpen(false);
    },
    trigger,
    panel,
  };
}

/** 外枠が配る今のパネル。AI を渡されていない外枠では null（引き金は出ない） */
export const AiDockContext = createContext<{ ai: ShellAi; dock: AiDockState } | null>(null);

/** すぐ上の帯がもう引き金を持っている */
const DockPlacedContext = createContext(false);

/** 引き金を持つ帯（SubPage・会社の帯）の下。中の見出しの帯（PageHeader・PageLoading ほか）は引き金を出さず、1 つの画面に 1 つだけになる（K-2062） */
export function AiDockBelow({ children }: { children: ReactNode }) {
  return <DockPlacedContext.Provider value={true}>{children}</DockPlacedContext.Provider>;
}

/** サブヘッダーの右端の引き金。帯の部品（PageHeader・ScopeHead・RoomHead・SubBar ほか）が 1 つずつ置く */
export function AiDockSlot() {
  const now = useContext(AiDockContext);
  const placed = useContext(DockPlacedContext);
  if (!now || placed) return null;
  const { ai, dock } = now;
  const here = ai.here === true;
  const label = here ? `${ai.name}に書く` : `${ai.name}を開く`;
  return (
    <button
      ref={dock.trigger}
      type="button"
      className="k-dock-open"
      aria-label={label}
      title={label}
      data-on={here || undefined}
      hidden={dock.open}
      {...(here ? {} : { "aria-expanded": dock.open, "aria-controls": DOCK_ID })}
      onClick={dock.toggle}
    >
      <Bot size={18} aria-hidden="true" />
      <span aria-hidden="true">{ai.name}</span>
    </button>
  );
}

export function AiDock({ ai, dock }: { ai: ShellAi; dock: AiDockState }) {
  if (ai.here) return null;
  const { fill } = dock;
  const own = fill?.kind === "own";
  const tab = ai.tab ?? (fill?.kind === "tab" ? fill : undefined);
  const more = tab !== undefined && dock.tab === "more";
  const talk = !more && !own;
  return (
    <aside ref={dock.panel} id={DOCK_ID} aria-label={ai.name} className="k-dock" tabIndex={-1} hidden={!dock.open}>
      <header className="k-dock-head">
        {tab ? (
          <nav className="k-dock-tabs" aria-label="右のパネルの切り替え">
            <button type="button" aria-current={more ? undefined : "true"} onClick={() => dock.onTab("ai")}>
              {ai.name}
            </button>
            <button type="button" aria-current={more ? "true" : undefined} onClick={() => dock.onTab("more")}>
              {tab.label}
              {tab.count ? (
                <span className="k-dock-count" aria-label={`まだ読んでいない書き込み ${tab.count} 件`}>
                  {tab.count}
                </span>
              ) : null}
            </button>
          </nav>
        ) : (
          <h2>{ai.name}</h2>
        )}
        {ai.onNew && talk ? (
          <button type="button" className="k-icon-btn" aria-label="新しい会話" title="新しい会話" onClick={ai.onNew}>
            <SquarePen size={16} aria-hidden="true" />
          </button>
        ) : null}
        {ai.href && talk ? (
          <Link className="k-icon-btn" aria-label="広い画面で開く" title="広い画面で開く" href={ai.href as Route}>
            <Maximize2 size={16} aria-hidden="true" />
          </Link>
        ) : null}
        <button type="button" className="k-icon-btn" aria-label="閉じる" title="閉じる" onClick={dock.close}>
          <X size={18} aria-hidden="true" />
        </button>
      </header>
      {dock.seen ? (
        <div key="ai" className="k-dock-body" hidden={!talk}>
          {ai.body}
        </div>
      ) : null}
      {ai.tab ? (
        <div key="tab" className="k-dock-body" hidden={!more}>
          {ai.tab.body}
        </div>
      ) : fill ? (
        <div key={fill.kind} ref={dock.setHost} className="k-dock-body" hidden={!own && !more} />
      ) : null}
    </aside>
  );
}
