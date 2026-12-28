// 「今日やること」の下絵の仮の値（K-2037・/dev/mock/v2/v2-today）。口の答えと同じ形なので、下絵も本体と同じ関数（today-data.ts・today-queue.ts）で行に直す
import type {
  DigestBody,
  QueueKey,
  QueueRow,
  TodayDay,
  TodayItem,
  TodayNote,
  TodayNotes,
  TodayQueue,
} from "./today-types";

export const AI_NAME = "高本のAI";
export const TODAY = "2026-09-09";
export const NOW = "2026-09-09T05:00:00Z";
const TOMORROW = "2026-09-10";
export const OTHER_DAY = "2026-09-11";

const TODO = { id: "s-todo", name: "未着手", key: "todo", color_key: "gray" };
const DOING = { id: "s-doing", name: "作業中", key: "doing", color_key: "indigo" };
const DONE = { id: "s-done", name: "完了", key: "done", color_key: "green" };

type Part = Partial<TodayItem> & Pick<TodayItem, "id" | "number" | "title">;
const item = (p: Part): TodayItem => ({
  stage: TODO,
  due_on: null,
  estimate_minutes: null,
  actual_minutes: null,
  done: false,
  delegated_to_clone: false,
  start_on: null,
  overdue: false,
  reason: "picked",
  moved: null,
  next_move: null,
  ai_pick: false,
  proposal: null,
  children: [],
  ...p,
});

const MAIL = item({
  id: "t1",
  number: "EG-131",
  title: "セイコー 山田様へ 追いメール",
  stage: DOING,
  due_on: TODAY,
  estimate_minutes: 15,
  next_move: "下書きを読んで送る",
  ai_pick: true,
});
const CONTRACT = item({
  id: "t2",
  number: "EG-128",
  title: "京蟻 契約書案を送る",
  due_on: "2026-09-08",
  overdue: true,
  estimate_minutes: 45,
  next_move: "押印欄を足す",
  ai_pick: true,
  children: [
    {
      id: "t2-1",
      number: "EG-129",
      title: "条文を直す",
      stage: DONE,
      due_on: null,
      estimate_minutes: 20,
      actual_minutes: 25,
      done: true,
      delegated_to_clone: false,
    },
    {
      id: "t2-2",
      number: "EG-130",
      title: "押印欄を足す",
      stage: TODO,
      due_on: TODAY,
      estimate_minutes: 25,
      actual_minutes: null,
      done: false,
      delegated_to_clone: false,
    },
  ],
});
const DATA = item({
  id: "t3",
  number: "EG-135",
  title: "ScoliVio データ受領の段取り確認",
  due_on: OTHER_DAY,
  estimate_minutes: 35,
  ai_pick: true,
});
const LEDGER = item({
  id: "t4",
  number: "EG-140",
  title: "発注ナビ 新着の確認",
  stage: DOING,
  delegated_to_clone: true,
  estimate_minutes: 20,
});
const FINISHED = item({
  id: "t5",
  number: "EG-126",
  title: "SOICO へ 日程の返事",
  stage: DONE,
  done: true,
  estimate_minutes: 15,
  actual_minutes: 12,
});
const ESTIMATE = item({
  id: "t6",
  number: "EG-137",
  title: "SOICO 概算見積を出す",
  due_on: OTHER_DAY,
  estimate_minutes: 90,
  reason: "carry",
});
const CARDS = item({ id: "t7", number: "EG-119", title: "名刺のデータ化（8月分）", due_on: TOMORROW, reason: "due" });

/** 日中（朝に確定した後） */
export const DAY: TodayDay = {
  date: TODAY,
  today: TODAY,
  view: "full",
  plan: {
    state: "committed",
    capacity_minutes: 240,
    committed_at: "2026-09-08T22:42:00Z",
    closed_at: null,
    estimate_minutes: 130,
    unestimated: 0,
    over: false,
    candidate_count: 6,
  },
  items: [MAIL, CONTRACT, DATA, LEDGER, FINISHED],
  candidates: [],
  more: false,
};
/** 朝（まだ確定していない） */
export const MORNING: TodayDay = {
  ...DAY,
  plan: { ...DAY.plan, state: "open", committed_at: null, candidate_count: null },
  items: [],
  candidates: [MAIL, CONTRACT, DATA, ESTIMATE, CARDS],
};
/** 残りを整理する（自分のAI の案つき） */
export const EVENING: TodayDay = {
  ...DAY,
  items: [
    { ...MAIL, proposal: "tomorrow" },
    { ...CONTRACT, proposal: "tomorrow" },
    { ...DATA, proposal: "drop" },
    FINISHED,
  ],
};
/** 締めた後 */
export const CLOSED: TodayDay = {
  ...DAY,
  plan: { ...DAY.plan, state: "closed", closed_at: "2026-09-09T09:10:00Z" },
  items: [{ ...MAIL, done: true, stage: DONE, actual_minutes: 10 }, FINISHED],
};
/** 別の日 */
export const OTHER: TodayDay = {
  ...DAY,
  date: OTHER_DAY,
  plan: { ...DAY.plan, state: "committed", committed_at: null, candidate_count: null },
  items: [DATA, ESTIMATE],
};
/** 会社の役がメンバーの人：配られた分だけ */
export const MEMBER: TodayDay = { ...DAY, view: "member", items: [], candidates: [MAIL, DATA], plan: MORNING.plan };

const ready = <B>(body: B): TodayNote<B> => ({
  state: "ready",
  requested_at: "2026-09-08T22:20:00Z",
  done_at: "2026-09-08T22:30:00Z",
  body,
});
export const DIGEST: DigestBody = {
  from_on: "2026-09-07",
  to_on: "2026-09-08",
  conversations: 7,
  decisions: 4,
  items: [
    {
      id: "d1",
      group: "learned",
      title: "山田様への連絡は電話でなくメール",
      note: "前の 3 回ともメールで返事が来た",
      state: "kept",
      raise_group_id: null,
    },
    {
      id: "d2",
      group: "raise",
      title: "請求書は税込で書く",
      note: "差し戻しが 2 回続いた",
      state: "kept",
      raise_group_id: "g-eg",
    },
    {
      id: "d3",
      group: "dropped",
      title: "明日の 10 時に電話する",
      note: "今回だけの話",
      state: "removed",
      raise_group_id: null,
    },
  ],
};
export const NOTES: TodayNotes = {
  date: TODAY,
  pc: "live",
  backlog: { days: 2, conversations: 7 },
  letter: ready({
    lead: "まず、セイコー 山田様への追いメールを今日中に。",
    text: "おはようございます。夜のうちに 3 件を進めました。山田様への追いメールは、先方の検討期限が明後日なので、今日中に送れば間に合います。今日の分は 3 件・見込み 1 時間 35 分です。",
  }),
  candidates: ready({
    ticket_ids: ["t1", "t2", "t3"],
    text: "SOICO の見積は明後日が期限なので、明日でも間に合います。",
    suggest_ticket_id: "t6",
    suggest_label: "SOICO の見積も今日に入れる",
  }),
  evening: ready({
    lead: "残り 3 件のうち、2 件は明日の朝いちばんに。",
    text: "データ受領の段取りは期限が明後日で、先方の返事待ちです。今日から外して、返事が来た日に出します。",
    moves: [],
  }),
  digest: { ...ready(DIGEST), state: "none", body: null, done_at: null },
};

const row = (p: Partial<QueueRow> & Pick<QueueRow, "id" | "number" | "title">): QueueRow => ({
  stage: TODO,
  owner: { member_id: "taka", name: "高本", ai: false },
  due_on: null,
  estimate_minutes: null,
  overdue: false,
  next_move: null,
  reason: null,
  since: "2026-09-08T15:00:00Z",
  goal: null,
  ...p,
});
const AI = { member_id: "taka", name: AI_NAME, ai: true };
const TANAKA = { member_id: "tanaka", name: "田中", ai: false };
const ROWS: Readonly<Record<QueueKey, readonly QueueRow[]>> = {
  blocked: [
    row({
      id: "k1",
      number: "EG-098",
      title: "東和商事 見積の再提出",
      reason: { kind: "hold", text: "先方の担当者が異動。新しい担当が決まったら再開" },
      since: "2026-08-28T05:00:00Z",
    }),
    row({
      id: "k2",
      number: "EG-141",
      title: "セイコー 着手金の請求書",
      owner: AI,
      reason: { kind: "approval", text: null },
    }),
  ],
  pool: [
    row({
      id: "p1",
      number: "EG-150",
      title: "みなと食品 提案書の一次案を作る",
      owner: TANAKA,
      due_on: TOMORROW,
      estimate_minutes: 120,
      next_move: "要件の 3 点を先方に確認する",
    }),
  ],
  orphan: [
    row({
      id: "o1",
      number: "EG-101",
      title: "さくら工務店 前回提案の再打診",
      due_on: "2026-09-04",
      overdue: true,
      estimate_minutes: 20,
      goal: { id: "g1", title: "あなたの受注 7件" },
    }),
  ],
};
export const queueSample = (view: QueueKey): TodayQueue => ({
  view,
  counts: { blocked: ROWS.blocked.length, pool: ROWS.pool.length, orphan: ROWS.orphan.length },
  rows: ROWS[view],
  more: false,
});
