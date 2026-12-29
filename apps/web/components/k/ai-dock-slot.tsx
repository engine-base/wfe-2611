"use client";
// 右のパネル（ai-dock.tsx）の、画面の側が使う分（K-2062）：サブヘッダーの右端の引き金・今のパネルの状態の形・1 つの画面に 1 つだけにする印。
//   見出しと読み込み中の部品（page.tsx・skeleton.tsx）が読む。その部品は Claude の中のカード（apps/mcp-ui）にも束ねられるので、
//   ここから next/link などの Next の物と、パネルの見た目（ai-dock.css）を読まない
import { Bot } from "lucide-react";
import { createContext, useContext, type Dispatch, type ReactNode, type RefObject, type SetStateAction } from "react";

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

export const DOCK_ID = "k-ai-dock";

export type Tab = "ai" | "more";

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
