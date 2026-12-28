"use client";
// タスク /tasks（K-2017）の押す物を、書く口へ結ぶ。下絵の部品は押された字だけを渡す（features/V2/tasks/act.tsx）ので、字 → 口をここで決める。
//   書く口は同時に 1 本だけ（答えを待つ間は次を送らない）。通ったら口の答えを置くか読み直し、断りは正本の文を知らせる（409 は読み直す）。
//   朝の選び・使える時間・夕方の行き先は、確定・締めを押すまで画面の中だけに持つ
import { useQueryClient } from "@tanstack/react-query";
import { useCallback, useEffect, useRef, useState } from "react";
import type { Ops } from "@kaname/contracts";
import { CATALOG } from "@kaname/errors/catalog";
import { notify } from "@/components/k";
import { settleDecided } from "@/features/F5/approve-complete/settle";
import { closeMovesOf, findItem, leftOf, startTomorrow } from "@/features/V2/tasks/task-data";
import type { DigestItem, TaskDay, TaskDayItem, TaskEdit } from "@/features/V2/tasks/task-data";
import type { TaskAddValues, TaskHandoverValues } from "@/features/V2/tasks/views";
import type { CallErr } from "@/lib/api/call";
import { SCREEN, refusalText, send, type TasksApi } from "./use-tasks";

/** 足す小窓の担当で「自分のAI」を選んだ時の値 */
export const MY_AI = "my-ai";
/** 目標の選びの値：自主目標・まだ決めない・在る目標（goal:<id>） */
export const GOAL_OWN = "own";
export const GOAL_NONE = "none";
export const GOAL_PREFIX = "goal:";
const CAPACITY_MAX = 1440;
/** 完了を取り消した時に戻る状態の鍵 */
const REOPEN_STAGE = "doing";
const CAPACITY_ERROR = "0 から 1440 までの数字で入れてください";
/** 足したばかりのチケットには確認項目が無いので、任せる口に渡す理由 */
const NO_SPEC_REASON = "タスクの画面から頼んだ仕事のため、確認項目はまだありません";
const OFFER_REASON = "引き継げる仕事から申し出ました";

type Errors = Readonly<Record<string, string>>;
const NO_ERRORS: Errors = {};
export type DayDialog =
  | { kind: "add"; parent: string | null }
  | { kind: "handover"; id: string }
  | { kind: "capacity" }
  | { kind: "approve"; id: string; said: string }
  | { kind: "return"; id: string };

const textOf = (code: string): string => CATALOG[code]?.message ?? "";
const oops = (title: string): void => void notify(title, { type: "error" });
const refuse = (r: CallErr): void => {
  if (r.kind !== "unauthenticated") oops(refusalText(r)); // 401 は入り直しへ移る
};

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

/** 見込み時間の字 → 分（「90」「30分」「1h30」「1h」）。空は null・読めなければ undefined */
export function parseMinutes(text: string): number | null | undefined {
  const t = text.normalize("NFKC").trim();
  if (t === "") return null;
  const plain = /^(\d{1,5})分?$/.exec(t);
  if (plain) return Number(plain[1]);
  const hours = /^(\d{1,3})h(\d{1,2})?$/i.exec(t);
  return hours ? Number(hours[1]) * 60 + Number(hours[2] ?? 0) : undefined;
}
/** 在る日の YYYY-MM-DD か */
export function isYmd(v: string | null): v is string {
  if (!v || !/^\d{4}-\d{2}-\d{2}$/.test(v)) return false;
  const at = new Date(`${v}T00:00:00Z`);
  return !Number.isNaN(at.getTime()) && at.toISOString().startsWith(v);
}

/** 目標の選びの値 → 印の口の体 */
const goalBody = (value: string) =>
  value.startsWith(GOAL_PREFIX)
    ? { goal_state: "goal", goal_id: value.slice(GOAL_PREFIX.length) }
    : { goal_state: value };

function addErrors(v: TaskAddValues, today: string): Errors {
  const due = v.due.normalize("NFKC").trim();
  const dueError = !isYmd(due) ? "期限は 2026-01-31 の形で入れてください" : due < today ? textOf("E-VAL-012") : "";
  return {
    ...(v.title.trim() === "" ? { title: "やることを入れてください" } : {}),
    ...(parseMinutes(v.estimate) === undefined ? { estimate: "見込み時間は 90 か 1h30 の形で入れてください" } : {}),
    ...(dueError ? { due: dueError } : {}),
  };
}
/** 口の欄の名前 → 小窓の欄の名前 */
const ADD_FIELDS: Readonly<Record<string, string>> = { title: "title", due_on: "due", estimate_minutes: "estimate" };
const fieldErrors = (r: CallErr): Errors =>
  Object.fromEntries(
    Object.entries(r.fields).flatMap(([k, text]) => {
      const name = ADD_FIELDS[k];
      return name ? [[name, text]] : [];
    }),
  );
const idIn = (data: unknown): string | null => {
  const id = typeof data === "object" && data !== null ? (data as { id?: unknown }).id : null;
  return typeof id === "string" ? id : null;
};

interface AddArgs {
  api: TasksApi;
  parent: string | null;
}
/** 作る口 →（AI なら任せる口）→ 印の口。作れなければ断りを返す。作れた後の失敗は、作れた事と一緒に知らせる */
async function createTask(
  v: TaskAddValues,
  ai: boolean,
  { api, parent }: AddArgs,
): Promise<CallErr | "no-right" | { failed: CallErr | null }> {
  const me = api.shell?.member.id;
  const scope = api.shell?.writable[0];
  if (!me || !scope) return "no-right";
  const kinds = await send("listTicketKinds", { screenId: SCREEN });
  if (!kinds.ok) return kinds;
  const rows: unknown = kinds.data;
  const kind = Array.isArray(rows) ? idIn(rows[0]) : null;
  if (!kind) return "no-right";
  const estimate = parseMinutes(v.estimate);
  const made = await send("createTicket", {
    body: {
      title: v.title.trim(),
      scope_id: scope,
      kind_id: kind,
      assignee_member_id: ai || v.owner === MY_AI ? me : v.owner,
      due_on: v.due.normalize("NFKC").trim(),
      ...(typeof estimate === "number" ? { estimate_minutes: estimate } : {}),
      ...(parent ? { parent_ticket_id: parent } : {}),
    },
    screenId: SCREEN,
  });
  if (!made.ok) return made;
  const id = idIn(made.data);
  if (!id) return { failed: null };
  const given = ai
    ? await send("delegateTicket", { params: { id }, body: { no_spec_reason: NO_SPEC_REASON }, screenId: SCREEN })
    : null;
  const next = v.nextMove.trim();
  const mark = await send("setTicketTaskMark", {
    params: { id },
    body: { ...(next ? { next_move: next } : {}), ...goalBody(v.goal) },
    screenId: SCREEN,
  });
  return { failed: given && !given.ok ? given : mark.ok ? null : mark };
}

interface DayArgs {
  api: TasksApi;
  d: TaskDay;
  aiName: string;
  open: string | null;
  /** 1 件を開く・閉じる（道を書き換える） */
  onOpen: (id: string | null) => void;
  onDigest: () => void;
  /** 押す物が在る行の id（承認待ちの行の［送る］） */
  rowOf: () => string | null;
  addFirst: boolean;
}

/** 一日の流れ（朝・日中・夕方）の押す物と小窓 */
export function useDayActs({ api, d, aiName, open, onOpen, onDigest, rowOf, addFirst }: DayArgs) {
  const qc = useQueryClient();
  const { busy, run } = useOneAtATime();
  const [picks, setPicks] = useState<readonly string[] | null>(null);
  const [capacity, setCapacity] = useState<number | undefined>(undefined);
  const [moves, setMoves] = useState<Readonly<Record<string, "tomorrow" | "drop">>>({});
  const [edit, setEdit] = useState<TaskEdit>(null);
  const [finished, setFinished] = useState<TaskDayItem | null>(null);
  const [dialog, setDialog] = useState<DayDialog | null>(addFirst ? { kind: "add", parent: null } : null);
  const [errors, setErrors] = useState<Errors>(NO_ERRORS);

  const inDay = new Set([...d.items, ...d.candidates].filter((t) => !t.done).map((t) => t.id));
  const first = d.plan.state === "open" ? d.candidates.filter((t) => t.ai_pick) : leftOf(d);
  // 人が選んだ物を残す（読み直しで無くなったチケットだけ外す）
  const picked = (picks ?? first.map((t) => t.id)).filter((id) => inDay.has(id));

  const openDialog = (next: DayDialog | null): void => {
    setErrors(NO_ERRORS);
    setDialog(next);
  };
  const deny = async (r: CallErr): Promise<false> => {
    refuse(r);
    if (r.status === 409) await api.reloadDay();
    return false;
  };
  const pick = (id: string, on: boolean): void => {
    setPicks(on ? [...picked.filter((x) => x !== id), id] : picked.filter((x) => x !== id));
    notify(on ? "今日のタスクに入れました" : "今日のタスクから外しました");
  };

  const commit = () =>
    run(async () => {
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
      notify("今日のタスクを確定しました");
      return true;
    });

  const complete = (id: string) =>
    run(async () => {
      const t = findItem(d, id);
      if (!t) return false;
      const r = await send("completeTicket", {
        params: { id },
        body: { conditions_confirmed: true },
        screenId: SCREEN,
      });
      settleDecided(qc, "tickets", r); // 左のメニューの数を合わせる
      if (!r.ok) return deny(r);
      await api.reloadDay();
      setFinished(t);
      if (open !== null && open !== id) onOpen(null); // 上の［取り消す］がどの 1 件かを 1 つに決める
      notify("終わりにしました");
      return true;
    });

  /** 終わりを取り消す：完了からは「作業中」へだけ開き直せる（K-388）。終える前の状態の id を送ると 409 になる */
  const undo = (id: string) =>
    run(async () => {
      const r = await send("updateTicket", { params: { id }, body: { stage_key: REOPEN_STAGE }, screenId: SCREEN });
      settleDecided(qc, "tickets", r);
      if (!r.ok) return deny(r);
      setFinished(null);
      await api.reloadDay();
      notify("終わりを取り消しました", { description: "状態は作業中に戻りました。" });
      return true;
    });

  /** 明日へ：開始日を次の日にする（期限が今日までの物は開始日を変えない）。確定した日の分に入っていれば、残りで確定し直して外す */
  const toTomorrow = (id: string) =>
    run(async () => {
      const from = d.date > d.today ? d.date : d.today;
      const start = startTomorrow(findItem(d, id), from);
      if (start !== null) {
        const r = await send("updateTicket", { params: { id }, body: { start_on: start }, screenId: SCREEN });
        if (!r.ok) return deny(r);
      }
      setPicks(picks || d.plan.state === "open" ? picked.filter((x) => x !== id) : null);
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
  const tidy = () =>
    run(async () => {
      const bad = await ask("evening");
      setEdit("close"); // 案を頼めなくても、人が選んで整理できる
      if (bad) return deny(bad);
      await api.reloadDay();
      notify("残りの振り分け案を頼みました");
      return true;
    });
  const digest = () =>
    run(async () => {
      const state = api.notes?.digest.state;
      if (state === "ready" || state === "pending") {
        onDigest();
        return true;
      }
      const bad = await ask("digest");
      if (bad) {
        refuse(bad);
        return false;
      }
      onDigest();
      notify("昨日の会話をまとめ始めました");
      return true;
    });
  const close = () =>
    run(async () => {
      const list = closeMovesOf(d, { picked, moves, open });
      // 契約の生成の型は行の中身を持たない（string[]）。形は口の決まり { ticket_id, to } のとおり
      const body = { date: d.date, moves: list } as unknown as Ops["closeMyTaskDay"]["body"];
      const r = await send("closeMyTaskDay", { body, screenId: SCREEN });
      if (!r.ok) return deny(r);
      await api.putDay(r.data);
      setMoves({});
      setEdit(null);
      return true;
    });

  const sendApproval = (id: string, said: string) =>
    run(async () => {
      const r = await send("approveApproval", { params: { id }, body: {}, screenId: SCREEN });
      settleDecided(qc, "approvals", r);
      openDialog(null);
      if (!r.ok) refuse(r);
      if (r.ok || r.status === 409 || r.status === 404) await api.reloadWait();
      if (!r.ok) return false;
      if (open === id) onOpen(null);
      notify(said);
      return true;
    });
  /** 取り消せない承認だけ、押す前に確かめる */
  const approve = (id: string, said: string): void => {
    const row = api.wait?.find((w) => w.id === id);
    if (!row) return;
    if (row.irreversible) openDialog({ kind: "approve", id, said });
    else void sendApproval(id, said);
  };

  const onAdd = (v: TaskAddValues, ai: boolean): void => {
    const bad = addErrors(v, d.today);
    setErrors(bad);
    if (Object.keys(bad).length > 0) return;
    const toAi = ai || v.owner === MY_AI;
    const parent = dialog?.kind === "add" ? dialog.parent : null;
    void run(async () => {
      const r = await createTask(v, toAi, { api, parent });
      if (r === "no-right") {
        oops(textOf("E-SEC-006"));
        return false;
      }
      if ("ok" in r) {
        const named = fieldErrors(r);
        setErrors(named);
        if (Object.keys(named).length === 0) refuse(r);
        return false;
      }
      openDialog(null);
      if (r.failed)
        notify(refusalText(r.failed), {
          type: "error",
          description: "タスクは足してあります。チケットの画面で続きを直せます。",
        });
      else notify(toAi ? `${aiName}に頼みました` : "タスクを足しました");
      await api.reloadDay();
      return r.failed === null;
    });
  };

  const onHandover = (v: TaskHandoverValues, kind: "pass" | "distribute"): void => {
    if (dialog?.kind !== "handover") return;
    const { id } = dialog;
    const reason = v.word.trim();
    const bad: Errors = {
      ...(v.to === "" ? { to: "相手を選んでください" } : {}),
      ...(reason === "" ? { word: "ひとことを入れてください" } : {}),
    };
    setErrors(bad);
    if (Object.keys(bad).length > 0) return;
    void run(async () => {
      const r = await send("createTicketHandover", {
        params: { id },
        body: { kind, to_member_id: v.to, reason },
        screenId: SCREEN,
      });
      if (!r.ok) return deny(r); // 小窓は開いたまま（入れた字を残す）
      openDialog(null);
      notify(kind === "pass" ? "引き継ぎを頼みました" : "担当を変えました");
      await api.reloadDay();
      return true;
    });
  };

  const onCapacity = (value: string): void => {
    const t = value.normalize("NFKC").trim();
    if (!/^\d{1,4}$/.test(t) || Number(t) > CAPACITY_MAX) return setErrors({ capacity: CAPACITY_ERROR });
    setCapacity(Number(t));
    openDialog(null);
  };

  /** 押された字 → する事 */
  const act = (label: string): void => {
    const suggest = api.notes?.candidates.body;
    if (suggest?.suggest_label === label && suggest.suggest_ticket_id) return pick(suggest.suggest_ticket_id, true);
    if (label === "今日を確定する") return void commit();
    if (label === "使える時間を変える") return openDialog({ kind: "capacity" });
    if (label === "タスクを足す") return openDialog({ kind: "add", parent: null });
    if (label === "足す") return openDialog({ kind: "add", parent: open });
    if (label === "今すぐ整理する") return void tidy();
    if (label === `${aiName}の案どおりに整理する`) return void close();
    if (label === "1 件ずつ") return onOpen(leftOf(d)[0]?.id ?? null);
    if (label === "まとめる") return void digest();
    if (label === "送る") {
      const id = rowOf();
      return id ? approve(id, "送りました") : undefined;
    }
    if (label === "取り消す") {
      const id = finished?.id ?? open;
      return id ? void undo(id) : undefined;
    }
    if (label === `${aiName}に分けてもらう`)
      return void notify("分ける案はまだ頼めません", { description: "子タスクは［足す］から 1 件ずつ足せます。" });
    if (!open) return;
    if (label === "承認して送る") return approve(open, "承認して送りました");
    if (label === "直してから送る") return void notify("直す欄はまだありません。文面はそのままです");
    if (label === `${aiName}に戻す`) return openDialog({ kind: "return", id: open });
    if (label === "終わりにする") return void complete(open);
    if (label === "引き継いでもらう") return openDialog({ kind: "handover", id: open });
    if (label === "今日に入れる") return pick(open, true);
    if (label === "今日はやらない") return pick(open, false);
    if (label === "明日へ" && edit !== "close") return void toTomorrow(open);
    if (label === "明日へ") return setMoves({ ...moves, [open]: "tomorrow" });
    if (label === "消す") return setMoves({ ...moves, [open]: "drop" });
  };
  /** 朝の計画の［直す］。締めた日・過ぎた日は直せない訳を出す */
  const onFix = (): void => {
    if (d.plan.state === "closed") return oops(textOf("E-TASK-003"));
    if (d.date < d.today) return oops(textOf("E-TASK-001"));
    setPicks(null);
    setEdit("pick");
  };
  // 別の 1 件を開いたら、終わりにした知らせは閉じる
  const shown = finished && (open === null || open === finished.id) ? finished : null;
  return {
    act,
    busy,
    picked,
    moves,
    edit,
    capacity,
    dialog,
    errors,
    finished: shown,
    openDialog,
    onFix,
    onAdd,
    onHandover,
    onCapacity,
    sendApproval,
    complete,
    undo,
  };
}
export type DayActs = ReturnType<typeof useDayActs>;

/** 引き継げる仕事の［引き継ぐ］・行き先のないタスクの［目標を選ぶ］ */
export function useQueueActs(api: TasksApi, rowOf: () => string | null) {
  const { busy, run } = useOneAtATime();
  const [goalOf, setGoalOf] = useState<string | null>(null);
  const [error, setError] = useState<string | undefined>(undefined);
  const done = async (r: { ok: true } | CallErr, said: string): Promise<boolean> => {
    if (r.ok) notify(said);
    else refuse(r);
    if (r.ok || r.status === 409 || r.status === 404) await api.reloadQueue();
    return r.ok;
  };
  const act = (label: string): void => {
    const id = rowOf();
    if (!id) return;
    if (label === "目標を選ぶ") {
      setError(undefined);
      setGoalOf(id);
    }
    if (label === "引き継ぐ")
      void run(async () => {
        const body = { kind: "offer", reason: OFFER_REASON };
        return done(
          await send("createTicketHandover", { params: { id }, body, screenId: SCREEN }),
          "引き継ぎを申し出ました",
        );
      });
  };
  const onGoal = (value: string): void => {
    if (!goalOf) return;
    if (value === "") return setError("どれか 1 つを選んでください");
    void run(async () => {
      const r = await send("setTicketTaskMark", { params: { id: goalOf }, body: goalBody(value), screenId: SCREEN });
      if (r.ok) setGoalOf(null);
      return done(r, "目標を決めました");
    });
  };
  return { act, busy, goalOf, error, onGoal, closeGoal: () => setGoalOf(null) };
}

const DIGEST_STATE: Readonly<Record<string, readonly [string, string]>> = {
  消す: ["removed", "消しました"],
  戻す: ["removed", "戻しました"],
  拾い直す: ["kept", "拾い直しました"],
  送る: ["sent", "送りました"],
};
/** 会話のまとめの行の押す物：直す・消す・戻す・拾い直す・送る・上げ先を変える */
export function useDigestActs(api: TasksApi) {
  const { busy, run } = useOneAtATime();
  const [dialog, setDialog] = useState<{ kind: "fix" | "raise"; item: DigestItem } | null>(null);
  const [error, setError] = useState<string | undefined>(undefined);
  const save = (id: string, body: Ops["updateTalkDigestItem"]["body"], said: string) =>
    run(async () => {
      const r = await send("updateTalkDigestItem", { params: { id }, body, screenId: SCREEN });
      if (r.ok) {
        setDialog(null);
        notify(said);
      } else refuse(r);
      if (r.ok || r.status === 409 || r.status === 404) await api.reloadNotes();
      return r.ok;
    });
  const onItem = (id: string, label: string): void => {
    const item = api.notes?.digest.body?.items.find((i) => i.id === id);
    if (!item) return;
    setError(undefined);
    if (label === "直す") return setDialog({ kind: "fix", item });
    if (label === "上げ先を変える") return setDialog({ kind: "raise", item });
    const next = DIGEST_STATE[label];
    if (next) void save(id, { state: next[0] }, next[1]);
  };
  const onFix = (v: { title: string; note: string }): void => {
    if (!dialog) return;
    const title = v.title.trim();
    if (title === "") return setError("覚えたことを入れてください");
    void save(dialog.item.id, { title, note: v.note.trim() }, "直しました");
  };
  const onRaise = (group: string): void => {
    if (!dialog) return;
    if (group === "") return setError("どれか 1 つを選んでください");
    void save(dialog.item.id, { raise_group_id: group }, "上げ先を変えました");
  };
  return { busy, dialog, error, onItem, onFix, onRaise, close: () => setDialog(null) };
}

interface DomArgs {
  /** 行の頭の印を付けた・外した。通らなければ false（印を元に戻す） */
  onCheck: (id: string, on: boolean) => Promise<boolean>;
  /** /tasks の中のリンクを押した（頁ごと読み直さずに移る） */
  onLink: (to: URL) => void;
}
const elementOf = (e: Event): Element | null => (e.target instanceof Element ? e.target : null);
const rowIdOf = (el: Element | null): string | null =>
  el?.closest("tr[data-ticket]")?.getAttribute("data-ticket") ?? null;

/** いま押した物が在る行の id（行の外なら null）。部品の onClick より先に覚える */
export function useRowId(): () => string | null {
  const row = useRef<string | null>(null);
  useEffect(() => {
    const onDown = (e: MouseEvent): void => {
      row.current = rowIdOf(elementOf(e));
    };
    document.addEventListener("click", onDown, true);
    return () => document.removeEventListener("click", onDown, true);
  }, []);
  return useCallback(() => row.current, []);
}

/** 下絵の部品が受け口を持たない押し方を拾う：行の頭の印と、頁の中のリンク */
export function useTaskDom(args: DomArgs): void {
  const latest = useRef(args);
  useEffect(() => {
    latest.current = args;
  });
  useEffect(() => {
    const onClick = (e: MouseEvent): void => {
      if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      const a = elementOf(e)?.closest<HTMLAnchorElement>("a[href]");
      if (!a || (a.target && a.target !== "_self")) return;
      const to = new URL(a.href, window.location.href);
      if (to.origin !== window.location.origin || to.pathname !== "/tasks") return;
      e.preventDefault();
      latest.current.onLink(to);
    };
    const onChange = (e: Event): void => {
      const box = e.target;
      const id = box instanceof HTMLInputElement && box.type === "checkbox" ? rowIdOf(box) : null;
      if (!id || !(box instanceof HTMLInputElement)) return;
      const on = box.checked;
      void latest.current.onCheck(id, on).then((ok) => {
        if (!ok) box.checked = !on;
      });
    };
    document.addEventListener("click", onClick);
    document.addEventListener("change", onChange);
    return () => {
      document.removeEventListener("click", onClick);
      document.removeEventListener("change", onChange);
    };
  }, []);
}
