"use client";
// アプリと通知 /settings/app（K-2023・K-2031）：口 listMyDevices と listMyAppDevices を、開いた時に 1 回ずつ読む。
//   くり返しては読まない。読み直すのは「もう一度読む」・窓に戻った時・「もう一度たずねる」の答えが 409／404 の時だけ。
//   Bridge の窓で開いた時は、この PC の通知の許可の状態を先に 1 回だけ届ける（失敗してもくり返さず、一覧は読む）。
//   つながっているか（navigator.onLine と online・offline の出来事）も、ここで見る
import { useQuery, useQueryClient, type UseQueryResult } from "@tanstack/react-query";
import { useCallback, useEffect, useRef, useState } from "react";
import { notify } from "@/components/k";
import type { AppDevice, AppPermission, BridgeDevice } from "@/features/V2/app-setup/shape";
import {
  askHere,
  bridgeVersionOf,
  installId,
  knownInstallId,
  permissionNow,
  platformOf,
} from "@/features/V2/app-setup/this-device";
import { call, type CallErr } from "@/lib/api/call";
import { inBridgeApp, rememberedDevice } from "@/lib/bridge-presence";

const SCREEN = "app-setup";
const KEY_PCS = ["k2023", "app-setup", "pcs"] as const;
const KEY_APPS = ["k2031", "app-setup", "apps"] as const;
const THIS_PC = "この PC";
const ONCE = {
  retry: false,
  retryOnMount: false,
  staleTime: Infinity,
  refetchOnWindowFocus: false,
  refetchOnReconnect: false,
} as const;

/** 読めなかった（口の断り・網の切れ） */
export class AppSetupReadError extends Error {
  constructor(readonly err: CallErr | null) {
    super(err?.code ?? "network");
  }
}

async function readPcs(): Promise<BridgeDevice[]> {
  let r;
  try {
    r = await call("listMyDevices", { screenId: SCREEN });
  } catch {
    throw new AppSetupReadError(null);
  }
  if (!r.ok) throw new AppSetupReadError(r);
  return r.data as unknown as BridgeDevice[];
}

async function readApps(): Promise<AppDevice[]> {
  let r;
  try {
    r = await call("listMyAppDevices", { screenId: SCREEN });
  } catch {
    throw new AppSetupReadError(null);
  }
  if (!r.ok) throw new AppSetupReadError(r);
  return r.data as unknown as AppDevice[];
}

export function useAppPcs(): UseQueryResult<BridgeDevice[], AppSetupReadError> {
  return useQuery<BridgeDevice[], AppSetupReadError>({ queryKey: KEY_PCS, queryFn: readPcs, ...ONCE });
}

/** この端末（Bridge の窓で開いた PC）の状態を届ける。届いた行を返す。届かなければ null */
async function putHere(
  install: string,
  pcs: readonly BridgeDevice[],
  permission: AppPermission,
  asked: boolean,
): Promise<AppDevice | null> {
  const ua = navigator.userAgent;
  const platform = platformOf(ua);
  if (!platform) return null;
  const version = bridgeVersionOf(ua);
  const label = pcs.find((d) => d.id === rememberedDevice())?.device_label ?? THIS_PC;
  try {
    const r = await call("putMyAppDevice", {
      params: { install_id: install },
      body: {
        platform,
        device_label: label,
        ...(version ? { app_version: version } : {}),
        permission,
        ...(asked ? { asked: true } : {}),
      },
      screenId: SCREEN,
    });
    return r.ok ? (r.data as unknown as AppDevice) : null;
  } catch {
    return null;
  }
}

/** 一覧の同じ端末の行を、届いた行で差し替える（無ければ足す） */
const withRow = (rows: readonly AppDevice[], row: AppDevice): AppDevice[] =>
  rows.some((d) => d.id === row.id) ? rows.map((d) => (d.id === row.id ? row : d)) : [...rows, row];

export interface AppSetupData {
  pcs: UseQueryResult<BridgeDevice[], AppSetupReadError>;
  apps: UseQueryResult<AppDevice[], AppSetupReadError>;
  /** この端末の install の印（Bridge の窓で届けた・前に届けた物。無ければ null） */
  thisInstall: string | null;
  /** 「もう一度たずねる」の答えを待っている */
  busy: boolean;
  /** 2 つの口を 1 回ずつ読み直す */
  reload: () => void;
  ask: (id?: string) => void;
}

export function useAppSetup(): AppSetupData {
  const client = useQueryClient();
  const pcs = useAppPcs();
  // Bridge の窓の中なら、届けが済む（か、届けない端末と分かる）まで、アプリの端末の一覧は読まない
  const [ready, setReady] = useState(false);
  const [thisInstall, setThisInstall] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const sent = useRef(false);
  const busyRef = useRef(false);
  const pcRows = pcs.data;
  const pcsFailed = pcs.isError;

  useEffect(() => {
    if (sent.current || (!pcRows && !pcsFailed)) return;
    sent.current = true;
    const permission = inBridgeApp() && platformOf(navigator.userAgent) ? permissionNow() : null;
    const install = permission ? installId() : knownInstallId();
    setThisInstall(install);
    if (!permission || !install || !pcRows) {
      setReady(true);
      return;
    }
    // 1 回だけ届ける。届かなくても、一覧は読む
    void putHere(install, pcRows, permission, false).finally(() => setReady(true));
  }, [pcRows, pcsFailed]);

  const apps = useQuery<AppDevice[], AppSetupReadError>({
    queryKey: KEY_APPS,
    queryFn: readApps,
    enabled: ready,
    ...ONCE,
  });

  const reload = useCallback(() => {
    void client.refetchQueries({ queryKey: KEY_PCS });
    void client.refetchQueries({ queryKey: KEY_APPS });
  }, [client]);

  // 窓に戻った時に読み直す（端末の側で許可を変えて戻って来た時のため）
  useEffect(() => {
    const back = () => {
      if (document.visibilityState === "visible" && sent.current) reload();
    };
    document.addEventListener("visibilitychange", back);
    return () => document.removeEventListener("visibilitychange", back);
  }, [reload]);

  const rows = apps.data;
  const ask = useCallback(
    (id?: string) => {
      const row = rows?.find((d) => d.id === id);
      if (!row || busyRef.current) return;
      busyRef.current = true;
      setBusy(true);
      const done = () => {
        busyRef.current = false;
        setBusy(false);
      };
      const label = row.device_label;
      const rereadApps = () => void client.refetchQueries({ queryKey: KEY_APPS });

      // この端末：その場で OS にたずね、答えを届けて、届いた行で差し替える
      if (thisInstall !== null && row.install_id === thisInstall && inBridgeApp()) {
        void (async () => {
          const answer = await askHere();
          const put = answer ? await putHere(thisInstall, pcRows ?? [], answer, true) : null;
          if (put) client.setQueryData<AppDevice[]>(KEY_APPS, (old) => withRow(old ?? [], put));
          else notify("届けられませんでした。もう一度開くと届きます", { type: "error" });
        })().finally(done);
        return;
      }

      // ほかの端末：端末に、通知の許可をもう一度たずねてもらう
      void (async () => {
        let r;
        try {
          r = await call("askMyAppDevicePermission", { params: { id: row.id }, screenId: SCREEN });
        } catch {
          r = null;
        }
        if (r?.ok) {
          notify(`${label} に、通知の許可をもう一度たずねました`, { description: "端末で「許可」を押すと届きます" });
        } else if (r?.status === 409) {
          notify(`${label} は、もう通知の許可を待っていません`);
          rereadApps();
        } else if (r?.status === 404) {
          notify("この端末は、もう一覧にありません");
          rereadApps();
        } else {
          notify("たずねられませんでした。もう一度お試しください", { type: "error" });
        }
      })().finally(done);
    },
    [rows, thisInstall, pcRows, client],
  );

  return { pcs, apps, thisInstall, busy, reload, ask };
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
