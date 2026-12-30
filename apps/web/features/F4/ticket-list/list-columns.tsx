"use client";
// 一覧の列と表示設定（K-251・一覧の共通の部品。「全部」の一覧 K-252 も使う）。
//   列はキャンバス Main どおり 9 つ（種別・番号・題名・状態・担当者・グループ・期限・予定・実績・更新・代表の答え answer=afc3b0f2fdb4。D-128.15 の 7 列を置き換えた）。
//   表示設定で出す列を選べる。番号と題名は外せない。選んだ列はこのブラウザ（localStorage）に覚える（口は足さない）。
//   覚えた値が文字の配列でなければ 9 つ全部。配列なら知っている鍵だけを使い、番号と題名は必ず足す。並びはいつも決まった並び
//   K-1596：会社の追加項目も列に選べる（columns.custom・既定は出さない・覚えは別の鍵 use-custom-columns.ts）。追加項目の無い会社では「追加項目」の組を出さない。
//     第 1 段では呼び手が columns.custom を渡さない（組は出ない）。表に列を描く第 2 段で渡す
import { useCallback, useEffect, useId, useRef, useState, type ReactNode } from "react";
import { Checkbox } from "@/components/k";
import { CF_SHOW_MAX, CUSTOM_FIELDS_LABEL } from "./custom-fields";
import type { CustomColumns } from "./use-custom-columns";

export const COLUMN_KEYS = [
  "kind",
  "number",
  "title",
  "stage",
  "assignee",
  "scope",
  "due",
  "estimate",
  "updated",
] as const;
/** 列「くり返し」（K-2022）。くり返すチケットの印が 1 つ以上在る時だけ、題名の次に出す。
 *  前からの 9 つ（COLUMN_KEYS・保存した見え方の columns）には入れず、出す・出さないの覚えも別の鍵に持つ */
export const REPEAT_COLUMN = "repeat";
export type ColumnKey = (typeof COLUMN_KEYS)[number] | typeof REPEAT_COLUMN;

export const COLUMN_LABEL: Record<ColumnKey, string> = {
  kind: "種別",
  number: "番号",
  title: "題名",
  stage: "状態",
  assignee: "担当者",
  scope: "グループ",
  due: "期限",
  estimate: "予定・実績",
  updated: "更新",
  repeat: "くり返し",
};
/** 外せない列 */
const FIXED = new Set<ColumnKey>(["number", "title"]);
/** スマホの幅（767 以下）の親子の木の並び：題名 → 番号 → 種別（出しているときだけ）→ ほかの列は決まった並びのまま（K-1594・下絵の並び） */
const PHONE_HEAD: readonly ColumnKey[] = ["title", "number", "kind"];
export const titleFirst = (cols: readonly ColumnKey[]): ColumnKey[] => [
  ...PHONE_HEAD.filter((k) => cols.includes(k)),
  ...cols.filter((k) => !PHONE_HEAD.includes(k)),
];
export const COLUMNS_STORAGE = "kaname.ticket-list.columns";
/** 列「くり返し」を外した覚え（値 "off"。無ければ出す） */
const REPEAT_STORAGE = "kaname.ticket-list.repeat-column";

/** 列の並びに、題名の次の「くり返し」を足す（on が偽ならそのまま） */
export function withRepeat(cols: readonly ColumnKey[], on: boolean): ColumnKey[] {
  if (!on) return [...cols];
  const at = cols.indexOf("title");
  return [...cols.slice(0, at + 1), REPEAT_COLUMN, ...cols.slice(at + 1)];
}
/** 表に出す列：選んだ列に、印が在って外していなければ「くり返し」を足す */
export const shownColumns = (c: Pick<Columns, "visible" | "marks" | "repeatOff">): ColumnKey[] =>
  withRepeat(c.visible, (c.marks?.size ?? 0) > 0 && c.repeatOff !== true);

/** 覚えた値を列の並びに直す（壊れていれば全部・知っている鍵だけ・番号と題名は必ず・決まった並び） */
export function parseColumns(raw: string | null): ColumnKey[] {
  if (raw === null) return [...COLUMN_KEYS];
  let v: unknown;
  try {
    v = JSON.parse(raw);
  } catch {
    return [...COLUMN_KEYS];
  }
  if (!Array.isArray(v) || !v.every((x) => typeof x === "string")) return [...COLUMN_KEYS];
  return columnsFrom(v as string[]);
}
/** 選んだ鍵を列の並びに直す（知っている鍵だけ・番号と題名は必ず・決まった並び） */
export function columnsFrom(keys: readonly string[]): ColumnKey[] {
  const picked = new Set<string>(keys);
  return COLUMN_KEYS.filter((k) => FIXED.has(k) || picked.has(k));
}

function readStored(): string | null {
  try {
    return window.localStorage.getItem(COLUMNS_STORAGE);
  } catch {
    return null;
  }
}
function writeStored(keys: ColumnKey[] | null): void {
  try {
    if (keys === null) window.localStorage.removeItem(COLUMNS_STORAGE);
    else window.localStorage.setItem(COLUMNS_STORAGE, JSON.stringify(keys));
  } catch {
    // 覚えられない（容量・プライベートの窓）ときは、この画面の間だけ効く
  }
}

function readRepeatOff(): boolean {
  try {
    return window.localStorage.getItem(REPEAT_STORAGE) === "off";
  } catch {
    return false;
  }
}
function writeRepeatOff(off: boolean): void {
  try {
    if (off) window.localStorage.setItem(REPEAT_STORAGE, "off");
    else window.localStorage.removeItem(REPEAT_STORAGE);
  } catch {
    // 覚えられないときは、この画面の間だけ効く
  }
}

export interface Columns {
  visible: ColumnKey[];
  toggle: (key: ColumnKey, on: boolean) => void;
  reset: () => void;
  /** 会社の追加項目の列（K-1596）。渡さない所（下絵・前からの呼び方）では追加項目の組を出さない */
  custom?: CustomColumns;
  /** くり返すチケットの印（チケットの id → 印の字・K-2022）。0 件・渡さない所では列「くり返し」を出さない */
  marks?: ReadonlyMap<string, string>;
  /** 列「くり返し」を表示設定で外している */
  repeatOff?: boolean;
}

const ALL_COLUMNS: ColumnKey[] = [...COLUMN_KEYS];
/** 出す列（このブラウザに覚えた値。サーバーで描くときと最初の描画は全部、描いた後に覚えた値に替える）。
 *  覚えが無ければグループの既定（fallback・K-2069）→ 全部。「はじめに戻す」は覚えを消す */
export function useColumns(marks?: ReadonlyMap<string, string>, fallback?: ColumnKey[]): Columns {
  const [own, setOwn] = useState<ColumnKey[] | null>(null);
  const visible = own ?? fallback ?? ALL_COLUMNS;
  const [repeatOff, setRepeatOff] = useState(false);
  useEffect(() => {
    const raw = readStored();
    setOwn(raw === null ? null : parseColumns(raw));
    setRepeatOff(readRepeatOff());
  }, []);
  const save = useCallback((next: ColumnKey[] | null) => {
    setOwn(next);
    writeStored(next);
  }, []);
  const toggle = useCallback(
    (key: ColumnKey, on: boolean) => {
      if (key === REPEAT_COLUMN) {
        setRepeatOff(!on);
        writeRepeatOff(!on);
        return;
      }
      if (FIXED.has(key)) return;
      const set = new Set(visible);
      if (on) set.add(key);
      else set.delete(key);
      save(COLUMN_KEYS.filter((k) => set.has(k)));
    },
    [save, visible],
  );
  const reset = useCallback(() => {
    save(null);
    setRepeatOff(false);
    writeRepeatOff(false);
  }, [save]);
  return { visible, toggle, reset, repeatOff, ...(marks ? { marks } : {}) };
}

export interface ColumnSettingsProps {
  columns: Columns;
  title: string;
  /** 画面ごとの項目（「表に出す列」の前に置く・自分に関わるものの見え方） */
  extra?: ReactNode;
  /** 画面ごとの項目（「表に出す列」の後に置く・一覧の見え方） */
  after?: ReactNode;
  /** 「はじめに戻す」で列のほかに戻すもの（自分に関わるものの見え方） */
  onReset?: () => void;
  /** 箱の足の文（渡さなければ「自分だけの見え方…」） */
  note?: string;
}
const OWN_NOTE = "自分だけの見え方。このブラウザに覚える（番号と題名は外せない）";

/** 重なる箱の置き場（body の下）と、そこに見えている選ぶ欄の一覧 */
const POPUP_LAYER = ".k-popup-layer";
const OPEN_POPUP = ".k-popup-layer:not([hidden]) .k-kselect-popup";

/** 表示設定（ボタンと、すぐ下に開く見え方の箱）。箱の中は「表に出す列」と、画面ごとの項目（extra・after）。箱は 1 つで「はじめに戻す」も 1 つ。
 *  Esc・押し直し・箱の外を押すと閉じ、閉じたらボタンに戻る。箱の位置の基準はボタンを包む要素（キャンバス MnView・F7 の .k-f7-saved-pop と同じ値） */
export function ColumnSettings({ columns, title, extra, after, onReset, note = OWN_NOTE }: ColumnSettingsProps) {
  const [open, setOpen] = useState(false);
  const id = useId();
  const btn = useRef<HTMLButtonElement>(null);
  const box = useRef<HTMLDivElement>(null);
  const close = useCallback((back: boolean) => {
    setOpen(false);
    if (back) btn.current?.focus();
  }, []);
  const custom = columns.custom;
  const loadCustom = custom?.load;
  // 箱を開いたら追加項目のマスタを読む（まだなら 1 回・K-1596）
  useEffect(() => {
    if (open) loadCustom?.();
  }, [open, loadCustom]);
  useEffect(() => {
    if (!open) return;
    box.current?.querySelector<HTMLInputElement>("input:not(:disabled)")?.focus();
    const onKey = (e: KeyboardEvent) => {
      // 箱の中の選ぶ欄の一覧が開いている間の Esc は一覧だけを閉じる（一覧は body の下の置き場に出る・K-1444）
      if (e.key === "Escape" && !e.defaultPrevented && !document.querySelector(OPEN_POPUP)) close(true);
    };
    const onDown = (e: MouseEvent) => {
      const t = e.target as Node;
      // 選ぶ欄の一覧（置き場 .k-popup-layer）の中を押したのは箱の外ではない
      if (t instanceof Element && t.closest(POPUP_LAYER)) return;
      if (!box.current?.contains(t) && !btn.current?.contains(t)) close(false);
    };
    document.addEventListener("keydown", onKey);
    document.addEventListener("mousedown", onDown);
    return () => {
      document.removeEventListener("keydown", onKey);
      document.removeEventListener("mousedown", onDown);
    };
  }, [open, close]);
  return (
    <span className="k-list-columns-anchor">
      <button
        ref={btn}
        type="button"
        className="k-list-tool"
        aria-expanded={open}
        aria-controls={id}
        onClick={() => (open ? close(true) : setOpen(true))}
      >
        表示設定
      </button>
      {open ? (
        <div ref={box} id={id} className="k-list-columns k-f7-saved-pop" role="dialog" aria-label={title}>
          <div className="k-list-columns-head">
            <b>{title}</b>
            <button
              type="button"
              className="k-list-text-btn"
              onClick={() => {
                columns.reset();
                custom?.reset();
                onReset?.();
              }}
            >
              はじめに戻す
            </button>
          </div>
          {extra}
          <div className="k-list-columns-group" role="group" aria-label="表に出す列">
            <p className="k-list-columns-title">表に出す列</p>
            <ul className="k-list-columns-list">
              {withRepeat(COLUMN_KEYS, (columns.marks?.size ?? 0) > 0).map((k) => (
                <li key={k}>
                  <Checkbox
                    className="k-list-columns-item"
                    checked={k === REPEAT_COLUMN ? columns.repeatOff !== true : columns.visible.includes(k)}
                    disabled={FIXED.has(k)}
                    onChange={(e) => columns.toggle(k, e.target.checked)}
                    data-choice="f4-list-columns"
                  >
                    {COLUMN_LABEL[k]}
                  </Checkbox>
                </li>
              ))}
            </ul>
          </div>
          {custom && custom.fields.length > 0 ? (
            <div className="k-list-columns-group" role="group" aria-label={CUSTOM_FIELDS_LABEL}>
              <p className="k-list-columns-title">{CUSTOM_FIELDS_LABEL}</p>
              <ul className="k-list-columns-list">
                {custom.fields.map((f) => {
                  const on = custom.visible.includes(f.id);
                  return (
                    <li key={f.id}>
                      <Checkbox
                        className="k-list-columns-item"
                        checked={on}
                        disabled={!on && custom.visible.length >= CF_SHOW_MAX}
                        onChange={(e) => custom.toggle(f.id, e.target.checked)}
                        data-choice="f4-list-columns"
                      >
                        {f.name}
                      </Checkbox>
                    </li>
                  );
                })}
              </ul>
            </div>
          ) : null}
          {after}
          <p className="k-list-columns-note">{note}</p>
        </div>
      ) : null}
    </span>
  );
}
