"use client";
// アプリと通知 /settings/app（K-2023）：口 listMyDevices を、開いた時に 1 回だけ読む（くり返しては読まない・「もう一度読む」で 1 回読み直す）。
//   つながっているか（navigator.onLine と online・offline の出来事）も、ここで見る
import { useQuery, type UseQueryResult } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { call, type CallErr } from "@/lib/api/call";
import type { BridgeDevice } from "@/features/V2/app-setup/shape";

/** 読めなかった（口の断り・網の切れ） */
export class AppSetupReadError extends Error {
  constructor(readonly err: CallErr | null) {
    super(err?.code ?? "network");
  }
}

async function readPcs(): Promise<BridgeDevice[]> {
  let r;
  try {
    r = await call("listMyDevices", { screenId: "app-setup" });
  } catch {
    throw new AppSetupReadError(null);
  }
  if (!r.ok) throw new AppSetupReadError(r);
  return r.data as unknown as BridgeDevice[];
}

export function useAppPcs(): UseQueryResult<BridgeDevice[], AppSetupReadError> {
  return useQuery<BridgeDevice[], AppSetupReadError>({
    queryKey: ["k2023", "app-setup", "pcs"],
    queryFn: readPcs,
    retry: false,
    retryOnMount: false,
    staleTime: Infinity,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
  });
}

/** インターネットにつながっていないか */
export function useOffline(): boolean {
  const [offline, setOffline] = useState(false);
  useEffect(() => {
    const look = () => setOffline(!navigator.onLine);
    look();
    window.addEventListener("online", look);
    window.addEventListener("offline", look);
    return () => {
      window.removeEventListener("online", look);
      window.removeEventListener("offline", look);
    };
  }, []);
  return offline;
}
