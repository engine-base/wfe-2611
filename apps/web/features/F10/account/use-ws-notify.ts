"use client";
// 自分の設定 › お知らせ：1 つのワークスペースの送り方（K-2014・中身は K-843・K-1593 の WsPanel から動きを変えずに移した物）。
//   本体の面（notify-screen.tsx の WsPanel）と v2 の面（features/V2/notices/screen.tsx）が同じフックを使う（写しを作らない）。
//   出来事の行（押した後の値・待っている行）は、届け方の数が 2 つの面で違うので、それぞれの面が send・settle を呼ぶ
import { useRef, useState } from "react";
import type { CallErr } from "@/lib/api/call";
import {
  TOP_FAIL,
  quietInvalid,
  quietValue,
  quietWire,
  type NotifyPatch,
  type QuietValue,
  type QuietWire,
} from "./notify-shape";
import { useNotifyWrite } from "./use-notify";

export type Fail = { kind: "auth" } | { kind: "refused"; text: string } | { kind: "failed" };
/** 保存の断りの扱い：401 は call が入り直しへ送る・409（止められない出来事など）は口の文・ほかは保存できなかった */
export function failOf(err: CallErr | null): Fail {
  if (err?.kind === "unauthenticated") return { kind: "auth" };
  if (err?.kind === "conflict") return { kind: "refused", text: err.message ?? TOP_FAIL };
  return { kind: "failed" };
}

export interface WsNotify {
  /** 上の赤い箱の字（無ければ null） */
  notice: string | null;
  /** 保存できなかった出来事の行 */
  failedKey: string | null;
  /** その名前を今送っているか */
  busyOf(what: string): boolean;
  /** 送って、答えで差し替える（失敗の字を返す。同じ名前を送っている間は送らない） */
  send(what: string, patch: NotifyPatch): Promise<Fail | null>;
  settle(f: Fail | null, rowKey?: string): void;
  /** 夜と休みの日：押した後の値が在ればそれ、無ければ答えの値 */
  quietOf(saved: QuietWire): QuietValue;
  quietFailed: boolean;
  onQuiet(next: QuietValue): Promise<void>;
  onPause(pause: string | null): Promise<void>;
  /** 止めていても知らせる：押した後の値が在ればそれ、無ければ答えの値 */
  urgentOf(saved: readonly string[]): string[];
  onUrgent(value: string, on: boolean, saved: readonly string[]): Promise<void>;
}

export function useWsNotify(workspaceId: string): WsNotify {
  const { saveNotify } = useNotifyWrite();
  const busy = useRef(new Set<string>());
  const [failedKey, setFailedKey] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  /** 夜と休みの日の押した後の値（答えを待つ間・保存できない値のあいだ）。null なら答えの値 */
  const [quiet, setQuiet] = useState<QuietValue | null>(null);
  const [quietFailed, setQuietFailed] = useState(false);
  /** 送っている間に押した夜と休みの日（最後の 1 つ） */
  const queued = useRef<QuietValue | null>(null);
  /** 時刻で止めない値を読んだときに欄へ残す時刻（最後に選んでいた時刻） */
  const keep = useRef<{ start: string; end: string } | undefined>(undefined);
  const [urgent, setUrgent] = useState<string[] | null>(null);

  const send = async (what: string, patch: NotifyPatch): Promise<Fail | null> => {
    if (busy.current.has(what)) return null;
    busy.current.add(what);
    const r = await saveNotify(workspaceId, patch);
    busy.current.delete(what);
    return r.ok ? null : failOf(r.err);
  };
  const settle = (f: Fail | null, rowKey?: string) => {
    if (!f) {
      setNotice(null);
      setFailedKey(null);
      return;
    }
    if (f.kind === "auth") return;
    setNotice(f.kind === "refused" ? f.text : TOP_FAIL);
    setFailedKey(f.kind === "failed" && rowKey ? rowKey : null);
  };
  // 押したらすぐ保存（K-1593）。始まりと終わりが同じ時刻のあいだは送らず、前に保存した値のまま（画面は押した値と誤りを出す）。
  //   送っている間に押した値は、答えの後に最後の 1 つだけ送る。失敗は前の値に戻し、行の補足と上の赤い箱（ほかの行と同じ）
  const onQuiet = async (next: QuietValue) => {
    setQuiet(next);
    setQuietFailed(false);
    keep.current = { start: next.start, end: next.end };
    if (quietInvalid(next)) {
      queued.current = null;
      return;
    }
    if (busy.current.has("quiet")) {
      queued.current = next;
      return;
    }
    let sending: QuietValue | null = next;
    let f: Fail | null = null;
    while (sending) {
      const now: QuietValue = sending;
      f = await send("quiet", { quiet_hours: quietWire(now) });
      sending = f ? null : queued.current;
      queued.current = null;
      if (!f) setQuiet((cur) => (cur === now ? null : cur));
    }
    if (f) {
      setQuiet(null);
      setQuietFailed(f.kind === "failed");
    }
    settle(f);
  };
  const onPause = async (pause: string | null) => settle(await send("pause", { pause }));
  const urgentOf = (saved: readonly string[]): string[] => urgent ?? [...saved];
  const onUrgent = async (value: string, on: boolean, saved: readonly string[]) => {
    const now = urgentOf(saved);
    const next = on ? [...now.filter((x) => x !== value), value] : now.filter((x) => x !== value);
    setUrgent(next);
    const f = await send("urgent", { urgent_override: next });
    setUrgent(null);
    settle(f);
  };

  return {
    notice,
    failedKey,
    busyOf: (what) => busy.current.has(what),
    send,
    settle,
    quietOf: (saved) => quiet ?? quietValue(saved, keep.current),
    quietFailed,
    onQuiet,
    onPause,
    urgentOf,
    onUrgent,
  };
}
