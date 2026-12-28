// アプリと通知（K-2031）：この端末の状態を読む（口は呼ばない）。Bridge の窓で開いた PC が、自分の通知の許可の状態を届ける時に使う。
//   install の印は端末の中（localStorage）に 1 つ作って覚える。通知の許可は OS の答え（Notification.permission）をそのまま読む
import type { AppPermission, AppPlatform } from "./shape";

const INSTALL_KEY = "kaname.app.install";
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

const newId = (): string | null =>
  typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID().toLowerCase() : null;

/** 覚えている install の印（まだ作っていない・読めないなら null。作らない） */
export function knownInstallId(): string | null {
  try {
    const v = window.localStorage.getItem(INSTALL_KEY);
    return v !== null && UUID.test(v) ? v : null;
  } catch {
    return null;
  }
}

/** この端末の install の印。無ければ作って覚える。置き場が使えない端末は null（届けない） */
export function installId(): string | null {
  const known = knownInstallId();
  if (known) return known;
  const made = newId();
  if (!made) return null;
  try {
    window.localStorage.setItem(INSTALL_KEY, made);
  } catch {
    return null;
  }
  return made;
}

/** UA から PC の種類（Mac・Windows だけ。ほかは null＝届けない） */
export function platformOf(ua: string): AppPlatform | null {
  if (/Macintosh|Mac OS X/.test(ua)) return "mac";
  if (/Windows/.test(ua)) return "win";
  return null;
}

/** UA に Bridge が付けた版（無ければ null） */
export function bridgeVersionOf(ua: string): string | null {
  return /KanameBridge\/([0-9.]+)/.exec(ua)?.[1] ?? null;
}

const toPermission = (v: string): AppPermission =>
  v === "granted" ? "granted" : v === "denied" ? "denied" : "pending";

/** いまの通知の許可の状態（通知の仕組みが無い端末は null） */
export function permissionNow(): AppPermission | null {
  if (typeof Notification === "undefined") return null;
  return toPermission(Notification.permission);
}

/** この場で OS に通知の許可をたずね、答えを返す（たずねられない端末は null） */
export async function askHere(): Promise<AppPermission | null> {
  if (typeof Notification === "undefined") return null;
  try {
    return toPermission(await Notification.requestPermission());
  } catch {
    return permissionNow();
  }
}
