"use client";
// 付けた資料の動き（K-2052・K-2066）：決まりを読む → 種類・大きさ・数・残りの量を先に確かめる → 通った物だけを上げる。
//   上げている間は取り消せる。上げられなかった物は残して、もう一度上げられる。
//   使う所：会話の書く欄（composer.tsx）・チケットのやり取り・チケットを作る面と本文（files.tsx の部品と組で使う）。口はここから呼ばない（attach.upload が呼ぶ）
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { TalkAttach, TalkFileRule } from "./model";
import { TALK_FILES, pickFiles, type FileState } from "./rules";

export interface TalkFile {
  key: string;
  name: string;
  size: number;
  state: FileState;
  id?: string | undefined;
  reason?: string | undefined;
  /** もう一度上げる意味が在るか */
  retry?: boolean | undefined;
  preview?: string | undefined;
  /** 置き終えた割合（0〜1）。分けて送る大きい物だけ */
  rate?: number | undefined;
}
/** 前に上げ終えた物（下書きに残した物） */
export interface KeptFile {
  id: string;
  name: string;
  size: number;
}
export interface TalkFiles {
  files: readonly TalkFile[];
  refused: readonly string[];
  /** 決まりを読んでいる間 */
  reading: boolean;
  rule: TalkFileRule;
  add: (list: readonly File[]) => void;
  /** 外す。上げている途中なら止める */
  drop: (key: string) => void;
  again: (key: string) => void;
  /** 送る資料を欄から外す。返す関数に、送れたか（true＝手放す・false＝元に戻す）を渡す */
  take: (list: readonly TalkFile[]) => (sent: boolean) => void;
  /** 前に上げ終えた物を並べる（今の並びは捨てる） */
  load: (list: readonly KeptFile[]) => void;
}

/** 下絵の口：外へ送らず、上がった形だけを返す（動きを渡されない部品が使う） */
export const LOCAL_ATTACH: TalkAttach = { upload: () => Promise.resolve({ ok: true, id: crypto.randomUUID() }) };

const FAILED = "上げられませんでした。もう一度上げてください";
export const RULE_FAILED = "ファイルの決まりを読み込めませんでした。もう一度選んでください";

export function useTalkFiles(attach: TalkAttach | undefined): TalkFiles {
  const [files, setFiles] = useState<readonly TalkFile[]>([]);
  const [refused, setRefused] = useState<readonly string[]>([]);
  const [reading, setReading] = useState(false);
  const raw = useRef(new Map<string, File>());
  /** 付いている物の鍵（送れたか分かるまでは持ち続ける） */
  const held = useRef(new Set<string>());
  const runs = useRef(new Map<string, AbortController>());
  const seq = useRef(0);
  const urls = useRef(new Set<string>());
  const gone = useRef(false);
  const now = useRef(attach);
  now.current = attach;
  const rule = useMemo(() => ({ ...TALK_FILES, ...attach?.rule }), [attach?.rule]);
  useEffect(() => {
    gone.current = false;
    const [made, going] = [urls.current, runs.current];
    return () => {
      gone.current = true;
      going.forEach((c) => c.abort());
      made.forEach((u) => URL.revokeObjectURL(u));
    };
  }, []);
  const put = useCallback((key: string, next: Partial<TalkFile>) => {
    setFiles((cur) => cur.map((f) => (f.key === key ? { ...f, ...next } : f)));
  }, []);
  const send = useCallback(
    async (key: string) => {
      const file = raw.current.get(key);
      const upload = now.current?.upload;
      if (!file || !upload) return;
      const run = new AbortController();
      runs.current.set(key, run);
      put(key, { state: "up", reason: undefined, rate: undefined });
      const ctl = {
        signal: run.signal,
        onProgress: (rate: number) => {
          if (!run.signal.aborted) put(key, { rate });
        },
      };
      const r = await upload(file, ctl).catch(() => ({ ok: false as const, reason: FAILED, retry: true }));
      if (runs.current.get(key) === run) runs.current.delete(key);
      if (run.signal.aborted) return;
      put(key, r.ok ? { state: "ok", id: r.id } : { state: "error", reason: r.reason, retry: r.retry });
    },
    [put],
  );
  const start = useCallback(
    (list: readonly File[], by: TalkFileRule) => {
      const r = pickFiles(list, held.current.size, by);
      setRefused(r.refused);
      const made = r.take.map((f): TalkFile => {
        const key = `f${++seq.current}`;
        raw.current.set(key, f);
        held.current.add(key);
        const preview = f.type.startsWith("image/") ? URL.createObjectURL(f) : undefined;
        if (preview) urls.current.add(preview);
        return { key, name: f.name, size: f.size, state: "up", preview };
      });
      setFiles((cur) => [...cur, ...made]);
      made.forEach((f) => void send(f.key));
    },
    [send],
  );
  const add = useCallback(
    (list: readonly File[]) => {
      const a = now.current;
      if (!a || list.length === 0) return;
      if (!a.readRule) return start(list, rule);
      setReading(true);
      setRefused([]);
      void a
        .readRule()
        .catch(() => null)
        .then((read) => {
          if (gone.current) return;
          setReading(false);
          if (read === null) return setRefused([RULE_FAILED]);
          start(list, { ...rule, ...read });
        });
    },
    [rule, start],
  );
  const drop = useCallback((key: string) => {
    runs.current.get(key)?.abort();
    runs.current.delete(key);
    raw.current.delete(key);
    held.current.delete(key);
    setRefused([]);
    setFiles((cur) => cur.filter((f) => f.key !== key));
  }, []);
  // 送れたか分かるまで数は減らさない（戻した時に上限を超えないため）
  const take = useCallback((list: readonly TalkFile[]) => {
    const keys = new Set(list.map((f) => f.key));
    setRefused([]);
    setFiles((cur) => cur.filter((f) => !keys.has(f.key)));
    return (sent: boolean) => {
      if (!sent) return setFiles((cur) => [...list, ...cur]);
      for (const k of keys) {
        raw.current.delete(k);
        held.current.delete(k);
      }
    };
  }, []);
  const load = useCallback((list: readonly KeptFile[]) => {
    runs.current.forEach((c) => c.abort());
    runs.current.clear();
    raw.current.clear();
    const kept = list.map((f): TalkFile => ({ ...f, key: `f${++seq.current}`, state: "ok" }));
    held.current = new Set(kept.map((f) => f.key));
    setRefused([]);
    setFiles(kept);
  }, []);
  const again = useCallback((key: string) => void send(key), [send]);
  return { files, refused, reading, rule, add, drop, again, take, load };
}

/** 上げ終えた物の id */
export const idsOf = (files: readonly TalkFile[]): string[] => files.flatMap((f) => (f.id ? [f.id] : []));

/** まだ送れない訳（上げている途中・上げられなかった物が残っている）。無ければ null。does は次にする事（「書き込め」） */
export function filesWhy(files: readonly { state: FileState }[], does: string): string | null {
  if (files.some((f) => f.state === "up")) return `ファイルを上げています。終わると${does}ます`;
  if (files.some((f) => f.state === "error")) return `上げられなかったファイルを外すか、もう一度上げると${does}ます`;
  return null;
}
