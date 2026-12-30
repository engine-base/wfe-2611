"use client";
// 設定の「DPA の雛形」の行の動き（K-2063）：getWorkspaceDpa を 1 回読む。描くのは dpa-row.tsx（見た目だけ）。
//   「PDF を開く」は押すたびに読み直し、その答えの期限つきの URL を新しい窓で開く（開いたままの頁の古い URL は使わない・版が替わっていれば新しい版が開く）
import { useQuery } from "@tanstack/react-query";
import { useRef, useState } from "react";
import { call } from "@/lib/api/call";
import { canOpenDpa, dpaDetail, isWorkspaceDpa, type WorkspaceDpaAnswer } from "./dpa-shape";
import type { DpaRowLook, DpaRowViewProps } from "./settings-dpa";
import { SCREEN } from "./use-settings";

const DPA_KEY = ["k2063", "workspace-dpa"] as const;
const OPEN_FAILED = "DPA の雛形を開けませんでした。もう一度押してください";

async function readDpa(): Promise<WorkspaceDpaAnswer> {
  const r = await call("getWorkspaceDpa", { screenId: SCREEN });
  if (!r.ok) throw new Error(r.code);
  const data: unknown = r.data;
  if (!isWorkspaceDpa(data)) throw new Error("答えの形が違う");
  return data;
}

/** 行に渡す値と動き */
export function useWorkspaceDpa(): DpaRowViewProps {
  const q = useQuery({ queryKey: DPA_KEY, queryFn: readDpa, retry: false, refetchOnWindowFocus: false });
  const [notice, setNotice] = useState<string | undefined>();
  const opening = useRef(false);

  const open = async (): Promise<void> => {
    if (opening.current) return;
    opening.current = true;
    setNotice(undefined);
    try {
      const r = await q.refetch();
      if (r.isError || !r.data) return setNotice(OPEN_FAILED);
      const dpa = r.data.dpa;
      if (!dpa) return; // もう出ていない：行が「まだありません」に替わる
      if (!canOpenDpa(dpa.url)) return setNotice(OPEN_FAILED);
      window.open(dpa.url, "_blank", "noopener");
    } finally {
      opening.current = false;
    }
  };

  const look: DpaRowLook = q.data
    ? q.data.dpa
      ? { kind: "ready", detail: dpaDetail(q.data.dpa) }
      : { kind: "none" }
    : q.isFetching
      ? { kind: "loading" }
      : { kind: "failed" };
  return { look, onOpen: () => void open(), onRetry: () => void q.refetch(), notice };
}
