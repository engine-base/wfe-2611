"use client";
// 受け取ったファイルを、画面の中で見せるための住所（blob:）にする（K-2066）。
//   見せる物が替わった時・頁を離れた時に、途中の受け取りを止め、住所を捨てて中身を手放す
import { useCallback, useEffect, useRef, useState } from "react";
import { DownloadError, type ReadOptions } from "./download-net";

export type FileView =
  { state: "reading"; rate: number | null } | { state: "ready"; url: string } | { state: "failed"; big: boolean };

/** key が同じ間は読み直さない（期限つきの住所は読むたびに変わるので、key に入れない）。load が null を返したら失敗 */
export function useFileBlob(
  key: string,
  load: (o: Pick<ReadOptions, "signal" | "onProgress">) => Promise<Blob | null>,
): FileView & { again: () => void } {
  const [view, setView] = useState<FileView>({ state: "reading", rate: null });
  const [tries, setTries] = useState(0);
  const latest = useRef(load);
  latest.current = load;
  useEffect(() => {
    const ctl = new AbortController();
    let url: string | null = null;
    setView({ state: "reading", rate: null });
    const onProgress = (rate: number): void => {
      if (!ctl.signal.aborted) setView({ state: "reading", rate });
    };
    latest
      .current({ signal: ctl.signal, onProgress })
      .then((blob) => {
        if (ctl.signal.aborted) return;
        if (!blob) return setView({ state: "failed", big: false });
        url = URL.createObjectURL(blob);
        setView({ state: "ready", url });
      })
      .catch((e: unknown) => {
        if (!ctl.signal.aborted) setView({ state: "failed", big: e instanceof DownloadError && e.kind === "big" });
      });
    return () => {
      ctl.abort();
      if (url) URL.revokeObjectURL(url);
    };
  }, [key, tries]);
  const again = useCallback(() => setTries((n) => n + 1), []);
  return { ...view, again };
}

export const percent = (rate: number): string => `${Math.floor(rate * 100)}%`;
