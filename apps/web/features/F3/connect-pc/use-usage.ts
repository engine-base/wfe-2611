"use client";
// 「PC と使った量」の使った量を読む（K-1960・口 getMyUsage）。箱を出す間に 1 回読む（enabled が true になった時）。
//   読めなかった時は値を出さず、正本の文の番号だけを返す（箱の中に 1 行で出す）。
//   何も出さない失敗：ログイン切れ（401・外枠が扱う）・口がまだ無い（404・501・画面より古い API）・見られない（403）。箱は空のまま
import { useCallback, useEffect, useRef, useState } from "react";
import { CATALOG } from "@kaname/errors/catalog";
import { PAGE_ERROR, errorText } from "@/components/k/error-of";
import { call, type CallErr } from "@/lib/api/call";
import type { NotifySetting } from "./usage-notify";
import { notifyAtOf, usageViewOf, type UsageView } from "./usage-text";

export interface UsageState {
  view: UsageView | null;
  /** 読めなかった時の正本の番号（E-PAGE-003 など）。読めた・読み中・ログイン切れは null */
  failed: string | null;
  /** 知らせる割合（K-1959）。読む前・読めなかった時は null */
  notify: NotifySetting | null;
}
type Read = Pick<UsageState, "view" | "failed">;
const IDLE: Read = { view: null, failed: null };
const QUIET: ReadonlySet<CallErr["kind"]> = new Set(["unauthenticated", "not_found", "forbidden", "not_built"]);

/** 失敗の答え → 箱に出す正本の番号（正本に無い番号は「読み込めませんでした」の番号に寄せる）。出さない失敗は null */
export function failedCodeOf(r: Pick<CallErr, "kind" | "code">): string | null {
  if (QUIET.has(r.kind)) return null;
  return CATALOG[r.code] ? r.code : PAGE_ERROR.loadFailed;
}

/** 設定を 1 回書く（K-1959・口 updateMyUsage）。書けたら null・書けなければ出す文（ログイン切れは call が入り直しへ送る） */
export async function saveUsageSetting(
  body: { notify_at_percent: number | null } | { primary_device_id: string | null },
): Promise<string | null> {
  try {
    const r = await call("updateMyUsage", { body, screenId: "bridge-setup" });
    if (r.ok) return null;
    return errorText(CATALOG[r.code] ? r.code : r.kind === "not_found" ? PAGE_ERROR.notFound : PAGE_ERROR.down).entry
      .message;
  } catch {
    return errorText(PAGE_ERROR.offline).entry.message; // 網が切れた（口に届かない）
  }
}

export function useUsage(enabled: boolean): UsageState {
  const [state, setState] = useState<Read>(IDLE);
  const [at, setAt] = useState<number | null | undefined>(undefined);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const sending = useRef(false);
  useEffect(() => {
    if (!enabled) return;
    let alive = true;
    void (async () => {
      const r = await call("getMyUsage", { screenId: "bridge-setup" });
      if (!alive) return;
      if (r.ok) {
        setState({ view: usageViewOf(r.data), failed: null });
        setAt(notifyAtOf(r.data));
      } else setState({ view: null, failed: failedCodeOf(r) });
    })();
    return () => {
      alive = false;
    };
  }, [enabled]);
  const onChange = useCallback(async (next: number | null): Promise<void> => {
    if (sending.current) return;
    sending.current = true;
    setBusy(true);
    setError(null);
    const failed = await saveUsageSetting({ notify_at_percent: next });
    // 書けた時だけ替える（書けなければ今の値のまま、文を出す）
    if (failed === null) setAt(next);
    else setError(failed);
    sending.current = false;
    setBusy(false);
  }, []);
  return {
    ...state,
    notify: at === undefined ? null : { at, busy, error, onChange: (n) => void onChange(n) },
  };
}
