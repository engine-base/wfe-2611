"use client";
// チケットのくり返しの口（K-2022）を呼ぶ：読む（getTicketRepeat）・決める（setTicketRepeat）・止める（pauseTicketRepeat）・使うスキル（setTicketSkill）。
//   頁 /tickets/:id/repeat は、読む口を開いた時に 1 回（再試行なし・窓に戻っても読み直さない）。
//   本体の詳細は読む口を呼ばず、詳細の答え getTicket の repeat を使う（takeRepeat）。スキルの一覧も、欄を開いた時に初めて読む（詳細を開く口の数を増やさない・K235-UI-003）。
//   書く口が通ったら答えで置き替え、読み直さない。
//   断られたら手元の決まりを送る前（保存してある値）に戻して知らせを出す。先にほかの人が変えた（409 E-RPT-002・E-RPT-004・E-RPT-005）と 404 は 1 回読み直す。
//   送っている間は busy（次を送らない）。字の欄（何時に・間隔の数）は欄から出た時に送る
import { useQuery, useQueryClient, type QueryClient } from "@tanstack/react-query";
import { useCallback, useRef, useState } from "react";
import { CATALOG } from "@kaname/errors/catalog";
import { notify } from "@/components/k";
import { PAGE_ERROR, errorCodeOf } from "@/components/k/error-of";
import { FORBIDDEN_TEXT } from "@/features/F4/items/use-field-save";
import {
  isRepeatApi,
  isSkillChoice,
  toBody,
  toRule,
  type SkillChoice,
  type TicketRepeatApi,
} from "@/features/V2/ticket-repeat/api-shape";
import { nextRun, nextText, type RepeatRule } from "@/features/V2/ticket-repeat/rule";
import { call, type CallErr } from "@/lib/api/call";

export const REPEAT_SCREEN = "tickets";
export const repeatKey = (id: string) => ["ticket-repeat", id] as const;
const SKILLS_KEY = ["my-skills"] as const;
/** 読み直す断り（先にほかの人が変えた・今は使えない） */
const REREAD = new Set(["E-RPT-002", "E-RPT-004", "E-RPT-005"]);
/** 字の欄の鍵（打っている間は送らない） */
const TEXT_KEYS = new Set(["time", "intervalN"]);
const NO_SKILLS: readonly SkillChoice[] = [];
const ONCE = { retry: false, staleTime: Infinity, refetchOnWindowFocus: false, refetchOnReconnect: false } as const;

type RepeatRead = { kind: "ok"; data: TicketRepeatApi } | { kind: "missing" } | { kind: "error"; code: string };
type Sent = { ok: true; data: unknown } | CallErr;

async function readRepeat(id: string): Promise<RepeatRead> {
  try {
    const r = await call("getTicketRepeat", { params: { id }, screenId: REPEAT_SCREEN });
    if (!r.ok) return r.status === 404 ? { kind: "missing" } : { kind: "error", code: errorCodeOf(r) };
    const data: unknown = r.data;
    return isRepeatApi(data) ? { kind: "ok", data } : { kind: "error", code: PAGE_ERROR.loadFailed };
  } catch {
    return { kind: "error", code: PAGE_ERROR.loadFailed }; // 網が切れた
  }
}

/** 比べる字（「今」は読むたびに進むので除く） */
const textOf = (r: RepeatRead): string =>
  JSON.stringify(r.kind === "ok" ? { ...r.data, now_ymd: null, now_time: null } : r);
/** 詳細の答え（getTicket）に載った repeat を、くり返しの答えとして置く。since は詳細を読み始めた時刻。
 *  読み始めた後に書いた答えが在る時・中身が同じ時・今回だけ読めなかった時は、置いてある値のまま（打っている途中の字も残る） */
export function takeRepeat(qc: QueryClient, id: string, raw: unknown, since: number): void {
  const had = qc.getQueryState<RepeatRead>(repeatKey(id));
  const next: RepeatRead = isRepeatApi(raw) ? { kind: "ok", data: raw } : { kind: "missing" };
  if (had?.data) {
    if (had.dataUpdatedAt > since || textOf(had.data) === textOf(next)) return;
    if (had.data.kind === "ok" && next.kind !== "ok") return;
  }
  qc.setQueryData<RepeatRead>(repeatKey(id), next);
}

/** 使えるスキルの一覧（読めなければ null） */
async function readSkills(): Promise<readonly SkillChoice[] | null> {
  try {
    const r = await call("listMySkills", { screenId: REPEAT_SCREEN });
    const rows: unknown = r.ok ? r.data : null;
    return Array.isArray(rows) ? rows.filter(isSkillChoice) : null;
  } catch {
    return null; // 網が切れた
  }
}
export interface SkillChoices {
  /** 読む前と読めない時は空 */
  rows: readonly SkillChoice[];
  wait: boolean;
  failed: boolean;
  /** 欄を開いた（初めての時だけ読む） */
  open: () => void;
}
/** atOnce：画面を開いた時に読む（偽なら、欄を開いた時に初めて読む） */
export function useSkillChoices(atOnce: boolean): SkillChoices {
  const [asked, setAsked] = useState(atOnce);
  const q = useQuery({ queryKey: SKILLS_KEY, queryFn: readSkills, enabled: asked, ...ONCE });
  const open = useCallback(() => setAsked(true), []);
  return { rows: q.data ?? NO_SKILLS, wait: asked && q.data === undefined, failed: q.data === null, open };
}

/** 断りの文：番号の文 → 403 は権限の文 → 口の文 → 落ちた時の文 */
export function refusalText(r: CallErr): string {
  const known = CATALOG[r.code]?.message;
  if (known) return known;
  if (r.status === 403) return FORBIDDEN_TEXT;
  return r.message ?? CATALOG[PAGE_ERROR.down]?.message ?? "";
}
const downText = (): string => CATALOG[PAGE_ERROR.down]?.message ?? "";

export interface TicketRepeatHook {
  state: "loading" | "ok" | "missing" | "error";
  /** error の時の番号 */
  code: string;
  /** 口の答え（state が ok の時だけ） */
  data: TicketRepeatApi | null;
  /** 手元の決まり（打っている途中の字を持つ） */
  rule: RepeatRule | null;
  skills: SkillChoices;
  busy: boolean;
  change: (patch: Partial<RepeatRule>) => void;
  /** 字の欄から出た（直した後の値で送る） */
  tidy: (patch: Partial<RepeatRule>) => void;
  pause: (paused: boolean) => void;
  stop: () => void;
  skill: (id: string | null) => void;
}

interface Draft {
  /** どの答えの上の手元の値か（答えが替わったら捨てる） */
  of: TicketRepeatApi;
  rule: RepeatRule;
}

/** from："page"＝読む口を自分で読む（頁 /repeat）／"detail"＝詳細の答えを待つ（takeRepeat が置く） */
export function useTicketRepeat(id: string, from: "page" | "detail"): TicketRepeatHook {
  const qc = useQueryClient();
  const q = useQuery({ queryKey: repeatKey(id), queryFn: () => readRepeat(id), enabled: from === "page", ...ONCE });
  const skills = useSkillChoices(from === "page");
  const [draft, setDraft] = useState<Draft | null>(null);
  const [busy, setBusy] = useState(false);
  const locked = useRef(false);
  const { refetch } = q;
  const read = q.data;
  const data = read?.kind === "ok" ? read.data : null;
  const rule = data ? (draft && draft.of === data ? draft.rule : toRule(data)) : null;

  /** 書く口を 1 回送る。通ったら答えで置き替えて said を出す。断られたら手元の値を戻して知らせる */
  const send = useCallback(
    async (fire: () => Promise<Sent>, said?: (next: TicketRepeatApi) => void): Promise<void> => {
      if (locked.current) return;
      locked.current = true;
      setBusy(true);
      let again = false;
      try {
        const r = await fire();
        if (r.ok) {
          const next: unknown = r.data;
          if (isRepeatApi(next)) {
            qc.setQueryData(repeatKey(id), { kind: "ok", data: next } satisfies RepeatRead);
            said?.(next);
          }
        } else {
          notify(refusalText(r), { type: "error" });
          again = r.status === 404 || (r.status === 409 && REREAD.has(r.code));
        }
      } catch {
        notify(downText(), { type: "error" }); // 網が切れた
      } finally {
        setDraft(null); // 通った時は答えの値・断られた時は保存してある値に戻す
        locked.current = false;
        setBusy(false);
      }
      if (again) await refetch();
    },
    [id, qc, refetch],
  );

  /** 手元の決まりを、保存してある値と違う時だけ送る（誤りが在れば送らない） */
  const save = useCallback(
    (base: TicketRepeatApi, next: RepeatRule): void => {
      const body = toBody(next, base.version);
      if (!body) return;
      if (JSON.stringify(body) === JSON.stringify(toBody(toRule(base), base.version))) return;
      void send(() => call("setTicketRepeat", { params: { id }, body: body as never, screenId: REPEAT_SCREEN }));
    },
    [id, send],
  );

  const apply = (patch: Partial<RepeatRule>, commit: boolean): void => {
    if (!data || !rule || locked.current) return;
    const next = { ...rule, ...patch };
    setDraft({ of: data, rule: next });
    if (commit) save(data, next);
  };

  return {
    state: q.isPending || !read ? "loading" : read.kind,
    code: read?.kind === "error" ? read.code : "",
    data,
    rule,
    skills,
    busy,
    change: (patch) => apply(patch, !Object.keys(patch).every((key) => TEXT_KEYS.has(key))),
    tidy: (patch) => apply(patch, true),
    pause: (paused) => {
      if (!data) return;
      void send(
        () =>
          call("pauseTicketRepeat", {
            params: { id },
            body: { paused, version: data.version },
            screenId: REPEAT_SCREEN,
          }),
        (next) => {
          if (paused) return notify("くり返しを止めました", { description: "「再開する」を押すまで動きません" });
          const now = { ymd: next.now_ymd, time: next.now_time };
          notify("くり返しを再開しました", {
            description: `次に動く日時：${nextText(nextRun(toRule(next), now, next.rest_days), now.ymd)}`,
          });
        },
      );
    },
    stop: () => {
      if (!data) return;
      void send(
        () =>
          call("setTicketRepeat", {
            params: { id },
            body: { on: false, version: data.version },
            screenId: REPEAT_SCREEN,
          }),
        () => notify("くり返しをやめました", { description: "これまで動いた回の記録は残っています" }),
      );
    },
    skill: (skillId) =>
      void send(() => call("setTicketSkill", { params: { id }, body: { skill_id: skillId }, screenId: REPEAT_SCREEN })),
  };
}
