"use client";
// 「今日やること」（K-2037）の押す物を、書く口へ結ぶ。
//   書く口は同時に 1 本だけ（答えを待つ間は次を送らない）。通ったら口の答えを置くか読み直し、断りは正本の文を知らせる（409 は読み直す）。
//   朝の選び・使える時間・夕方の行き先は、確定・締めを押すまで画面の中だけに持つ。1 件を直す・子を足すは、いつものチケットの窓でする
import { useQueryClient } from "@tanstack/react-query";
import { useCallback, useRef, useState } from "react";
import type { Ops } from "@kaname/contracts";
import { CATALOG } from "@kaname/errors/catalog";
import { notify } from "@/components/k";
import { settleDecided } from "@/features/F5/approve-complete/settle";
import type { CallErr } from "@/lib/api/call";
import { closeMovesOf, findItem, leftOf } from "@/features/V2/today/today-data";
import type { DigestAct } from "@/features/V2/today/today-queue";
import { startTomorrow } from "@/features/V2/today/today-text";
import type { DigestLine, Move, TodayDay, TodayEdit } from "@/features/V2/today/today-types";
import { SCREEN, refusalText, send, type TodayApi } from "./use-today";

/** 目標の選びの値：自主目標・在る目標（goal:<id>） */
export const GOAL_OWN = "own";
export const GOAL_PREFIX = "goal:";
const CAPACITY_MAX = 1440;
/** 完了を取り消した時に戻る状態の鍵 */
const REOPEN_STAGE = "doing";
const CAPACITY_ERROR = "0 から 1440 までの数字で入れてください";
const CHOOSE_ONE = "どれか 1 つを選んでください";
const OFFER_REASON = "引き継げる仕事から申し出ました";

const oops = (title: string): void => void notify(title, { type: "error" });
const refuse = (r: CallErr): void => {
  if (r.kind !== "unauthenticated") oops(refusalText(r)); // 401 は入り直しへ移る
};
/** 読み直して合わせる断り（ほかの人が先に変えた・もう無い） */
const isStale = (r: CallErr): boolean => r.status === 409 || r.status === 404;

/** 書く口は 1 本ずつ：答えを待つ間は次を始めない（始めなかった時は false） */
function useOneAtATime() {
  const sending = useRef(false);
  const [busy, setBusy] = useState(false);
  const run = useCallback(async (work: () => Promise<boolean>): Promise<boolean> => {
    if (sending.current) return false;
    sending.current = true;
    setBusy(true);
    try {
      return await work();
    } finally {
      sending.current = false;
      setBusy(false);
    }
  }, []);
  return { busy, run };
}

/** 目標の選びの値 → 印の口の体 */
const goalBody = (value: string) =>
  value.startsWith(GOAL_PREFIX)
    ? { goal_state: "goal", goal_id: value.slice(GOAL_PREFIX.length) }
    : { goal_state: value };

interface DayArgs {
  api: TodayApi;
  d: TodayDay;
  /** 会話のまとめの見え方へ移る */
  onDigest: () => void;
}

/** 一日の流れ（朝・日中・夕方）の押す物 */
export function useDayActs({ api, d, onDigest }: DayArgs) {
  const qc = useQueryClient();
  const { busy, run } = useOneAtATime();
  const [picks, setPicks] = useState<readonly string[] | null>(null);
  const [capacity, setCapacity] = useState<number | undefined>(undefined);
  const [moves, setMoves] = useState<Readonly<Record<string, Move>>>({});
  const [edit, setEdit] = useState<TodayEdit>(null);
  /** 使える時間の小窓（開いていなければ null）。error＝入れた値の訳 */
  const [asking, setAsking] = useState<{ error?: string } | null>(null);

  const inDay = new Set([...d.items, ...d.candidates].filter((t) => !t.done).map((t) => t.id));
  const first = d.plan.state === "open" ? d.candidates.filter((t) => t.ai_pick) : leftOf(d);
  // 人が選んだ物を残す（読み直しで無くなったチケットだけ外す）
  const picked = (picks ?? first.map((t) => t.id)).filter((id) => inDay.has(id));

  const deny = async (r: CallErr): Promise<false> => {
    refuse(r);
    if (isStale(r)) await api.reloadDay();
    return false;
  };
  const onPick = (id: string, on: boolean): void =>
    setPicks(on ? [...picked.filter((x) => x !== id), id] : picked.filter((x) => x !== id));

  const onCommit = (): void =>
    void run(async () => {
      const body = {
        date: d.date,
        ticket_ids: [...picked],
        ...(capacity !== undefined ? { capacity_minutes: capacity } : {}),
      };
      const r = await send("commitMyTaskDay", { body, screenId: SCREEN });
      if (!r.ok) return deny(r);
      await api.putDay(r.data);
      setPicks(null);
      setCapacity(undefined);
      setEdit(null);
      notify(d.date === d.today ? "今日やるチケットを確定しました" : "この日にやるチケットを確定しました");
      return true;
    });

  const complete = (id: string): void =>
    void run(async () => {
      const r = await send("completeTicket", {
        params: { id },
        body: { conditions_confirmed: true },
        screenId: SCREEN,
      });
      settleDecided(qc, "tickets", r); // 左のメニューの数を合わせる
      if (!r.ok) return deny(r);
      await api.reloadDay();
      notify("終わりにしました");
      return true;
    });
  /** 終わりを取り消す：完了からは「作業中」へだけ開き直せる（K-388）。終える前の状態の id を送ると 409 になる */
  const undo = (id: string): void =>
    void run(async () => {
      const r = await send("updateTicket", { params: { id }, body: { stage_key: REOPEN_STAGE }, screenId: SCREEN });
      settleDecided(qc, "tickets", r);
      if (!r.ok) return deny(r);
      await api.reloadDay();
      notify("終わりを取り消しました", { description: "状態は作業中に戻りました。" });
      return true;
    });

  /** 明日へ：開始日を次の日にする（期限が今日までの物は開始日を変えない）。確定した日の分に入っていれば、残りで確定し直して外す */
  const onTomorrow = (id: string): void =>
    void run(async () => {
      const from = d.date > d.today ? d.date : d.today;
      const start = startTomorrow(findItem(d, id), from);
      if (start !== null) {
        const r = await send("updateTicket", { params: { id }, body: { start_on: start }, screenId: SCREEN });
        if (!r.ok) return deny(r);
      }
      const rest = leftOf(d).map((t) => t.id);
      if (d.plan.state === "committed" && d.date >= d.today && rest.includes(id)) {
        const c = await send("commitMyTaskDay", {
          body: { date: d.date, ticket_ids: rest.filter((x) => x !== id) },
          screenId: SCREEN,
        });
        if (!c.ok) return deny(c);
        await api.putDay(c.data);
      } else await api.reloadDay();
      notify("明日に回しました");
      return true;
    });

  const ask = async (kind: "evening" | "digest"): Promise<CallErr | null> => {
    const r = await send("requestMyTaskNote", { body: { date: d.date, kind }, screenId: SCREEN });
    if (!r.ok) return r;
    await api.reloadNotes();
    return null;
  };
  /** 残りを整理する：形はいつも開く（AI の案を待たない）。PC がつながっている時だけ、AI に行き先の案を頼む */
  const onTidy = (): void => {
    setMoves({});
    setEdit("close");
    if (api.notes?.pc !== "live") return;
    void run(async () => {
      const bad = await ask("evening");
      if (bad) refuse(bad);
      return bad === null;
    });
  };
  const digest = (): void =>
    void run(async () => {
      const state = api.notes?.digest.state;
      if (state !== "ready" && state !== "pending") {
        const bad = await ask("digest");
        if (bad) {
          refuse(bad);
          return false;
        }
      }
      onDigest();
      return true;
    });
  const onClose = (): void =>
    void run(async () => {
      // 契約の生成の型は行の中身を持たない（string[]）。形は口の決まり { ticket_id, to } のとおり
      const body = {
        date: d.date,
        moves: closeMovesOf(d, { picked, moves }),
      } as unknown as Ops["closeMyTaskDay"]["body"];
      const r = await send("closeMyTaskDay", { body, screenId: SCREEN });
      if (!r.ok) return deny(r);
      await api.putDay(r.data);
      setMoves({});
      setEdit(null);
      return true;
    });

  const setRoom = (value: string): void => {
    const t = value.normalize("NFKC").trim();
    if (!/^\d{1,4}$/.test(t) || Number(t) > CAPACITY_MAX) return setAsking({ error: CAPACITY_ERROR });
    setCapacity(Number(t));
    setAsking(null);
  };

  return {
    busy,
    picked,
    moves,
    edit,
    /** 朝に変えた、使える時間（分）。変えていなければ undefined */
    capacity,
    room: { asking, onGo: setRoom, onClose: () => setAsking(null) },
    acts: {
      onCommit,
      onFix: () => {
        setPicks(null);
        setEdit("pick");
      },
      onStop: () => {
        setPicks(null);
        setMoves({});
        setEdit(null);
      },
      onCapacity: () => setAsking({}),
      onPick,
      onDone: (id: string, on: boolean) => (on ? complete(id) : undo(id)),
      onTomorrow,
      onMove: (id: string, to: Move) => setMoves({ ...moves, [id]: to }),
      onTidy,
      onClose,
      onDigest: digest,
    },
  };
}

/** 行の［引き継いでもらう］：小窓で相手とひとことを入れて頼む（相手が受けるまで担当は替わらない） */
export function useHandoverActs(api: TodayApi) {
  const { busy, run } = useOneAtATime();
  const [id, setId] = useState<string | null>(null);
  const [error, setError] = useState<string | undefined>(undefined);
  const open = (next: string): void => {
    setError(undefined);
    setId(next);
  };
  const onGo = (v: { to: string; word: string }): void => {
    if (!id) return;
    const reason = v.word.trim();
    if (v.to === "") return setError("相手を選んでください");
    if (reason === "") return setError("ひとことを入れてください");
    setError(undefined);
    void run(async () => {
      const body = { kind: "pass", to_member_id: v.to, reason };
      const r = await send("createTicketHandover", { params: { id }, body, screenId: SCREEN });
      if (r.ok) {
        setId(null);
        notify("引き継ぎを頼みました");
      } else refuse(r); // 小窓は開いたまま（入れた字を残す）
      if (r.ok || isStale(r)) await api.reloadDay();
      return r.ok;
    });
  };
  return { busy, id, error, open, onGo, close: () => setId(null) };
}

/** 引き継げる仕事の［引き継ぐ］・目標が決まっていないチケットの［目標を選ぶ］ */
export function useQueueActs(api: TodayApi) {
  const { busy, run } = useOneAtATime();
  const [goalOf, setGoalOf] = useState<string | null>(null);
  const [error, setError] = useState<string | undefined>(undefined);
  const done = async (r: { ok: true } | CallErr, said: string): Promise<boolean> => {
    if (r.ok) notify(said);
    else refuse(r);
    if (r.ok || isStale(r)) await api.reloadQueue();
    return r.ok;
  };
  const onTake = (id: string): void =>
    void run(async () => {
      const body = { kind: "offer", reason: OFFER_REASON };
      return done(
        await send("createTicketHandover", { params: { id }, body, screenId: SCREEN }),
        "引き継ぎを申し出ました",
      );
    });
  const openGoal = (id: string): void => {
    setError(undefined);
    setGoalOf(id);
  };
  const onGoal = (value: string): void => {
    if (!goalOf) return;
    if (value === "") return setError(CHOOSE_ONE);
    void run(async () => {
      const r = await send("setTicketTaskMark", { params: { id: goalOf }, body: goalBody(value), screenId: SCREEN });
      if (r.ok) setGoalOf(null);
      return done(r, "目標を決めました");
    });
  };
  return { busy, goalOf, error, onTake, openGoal, onGoal, closeGoal: () => setGoalOf(null) };
}

/** 会話のまとめの行の押す物 → 変える先の state と、知らせの字（直す・上げ先を変えるは小窓を開く） */
const DIGEST_STATE: Readonly<Record<Exclude<DigestAct, "fix" | "raise">, readonly [string, string]>> = {
  remove: ["removed", "消しました"],
  restore: ["removed", "戻しました"],
  keep: ["kept", "拾い直しました"],
  send: ["sent", "送りました"],
};
export function useDigestActs(api: TodayApi) {
  const { busy, run } = useOneAtATime();
  const [dialog, setDialog] = useState<{ kind: "fix" | "raise"; item: DigestLine } | null>(null);
  const [error, setError] = useState<string | undefined>(undefined);
  const save = (id: string, body: Ops["updateTalkDigestItem"]["body"], said: string) =>
    run(async () => {
      const r = await send("updateTalkDigestItem", { params: { id }, body, screenId: SCREEN });
      if (r.ok) {
        setDialog(null);
        notify(said);
      } else refuse(r);
      if (r.ok || isStale(r)) await api.reloadNotes();
      return r.ok;
    });
  const onItem = (id: string, act: DigestAct): void => {
    const item = api.notes?.digest.body?.items.find((i) => i.id === id);
    if (!item) return;
    setError(undefined);
    if (act === "fix" || act === "raise") return setDialog({ kind: act, item });
    const [state, said] = DIGEST_STATE[act];
    void save(id, { state }, said);
  };
  const onFix = (v: { title: string; note: string }): void => {
    if (!dialog) return;
    const title = v.title.trim();
    if (title === "") return setError("覚えたことを入れてください");
    void save(dialog.item.id, { title, note: v.note.trim() }, "直しました");
  };
  const onRaise = (group: string): void => {
    if (!dialog) return;
    if (group === "") return setError(CHOOSE_ONE);
    void save(dialog.item.id, { raise_group_id: group }, "上げ先を変えました");
  };
  return { busy, dialog, error, onItem, onFix, onRaise, close: () => setDialog(null) };
}
