// 支払い方法の確定（K-2043）：支払い方法を先に保存し、プランが違えば続けて変える。済んだ所は覚え、やり直しは残りから（2 回目を送らない）。
//   請求書払い＝宛先の保存 → いまカードなら外す。カード＝登録を確定する口（サーバーが決済の会社に読み直す）。金額はどの口にも送らない。
//   本人確認の取り直しを求められたら step_up を返し、呼ぶ側が小窓を通した後にもう一度呼ぶ
import { useRef } from "react";
import { CATALOG } from "@kaname/errors/catalog";
import { PAGE_ERROR } from "@/components/k/error-of";
import { call, type CallErr } from "@/lib/api/call";
import type { ContactIn } from "../billing/billing-shape";
import { SCREEN } from "./screen-id";

export interface CommitInput {
  method: "card" | "invoice";
  setupId: string | null;
  contact: ContactIn;
  /** いまカード払いか */
  onCard: boolean;
  planKey: string;
  currentPlan: string;
}
export interface Retried {
  charged: number;
  failed: number;
}
export type CommitResult =
  | { kind: "ok"; retried: Retried }
  | { kind: "step_up" }
  | { kind: "fields"; fields: Record<string, string> }
  | { kind: "failed"; text: string };

const DOWN = CATALOG[PAGE_ERROR.down]?.message ?? "";
const PLAN_PREFIX = "支払い方法は登録できました。プランは変えられませんでした。";

const failure = (r: CallErr, prefix = ""): CommitResult => {
  if (r.kind === "step_up") return { kind: "step_up" };
  return { kind: "failed", text: prefix + (CATALOG[r.code]?.message ?? r.message ?? DOWN) };
};

export function useCommit() {
  // 済んだ段。支払い方法は、同じ中身で済んでいる時だけ飛ばす（戻って替えたら送り直す）
  const done = useRef<{ method: string | null; contact: string | null; retried: Retried }>({
    method: null,
    contact: null,
    retried: { charged: 0, failed: 0 },
  });

  const saveMethod = async (i: CommitInput): Promise<CommitResult | null> => {
    if (i.method === "card") {
      const key = `card:${i.setupId}`;
      if (done.current.method === key) return null;
      const r = await call("saveCard", { body: { setup_ref: i.setupId ?? "" } as never, screenId: SCREEN });
      if (!r.ok) return failure(r);
      const d = r.data as unknown as { charged: number; charge_failed: number };
      done.current = { ...done.current, method: key, retried: { charged: d.charged, failed: d.charge_failed } };
      return null;
    }
    const contact = JSON.stringify(i.contact);
    if (done.current.contact !== contact) {
      const r = await call("updateBillingContact", { body: i.contact, screenId: SCREEN });
      if (!r.ok)
        return r.status === 422 && Object.keys(r.fields).length > 0 ? { kind: "fields", fields: r.fields } : failure(r);
      done.current = { ...done.current, contact };
    }
    const cardNow = done.current.method === null ? i.onCard : done.current.method.startsWith("card:");
    if (cardNow) {
      const r = await call("removeCard", { screenId: SCREEN });
      if (!r.ok) return failure(r);
    }
    done.current = { ...done.current, method: "invoice", retried: { charged: 0, failed: 0 } };
    return null;
  };

  return async (i: CommitInput): Promise<CommitResult> => {
    try {
      const stopped = await saveMethod(i);
      if (stopped) return stopped;
    } catch {
      return { kind: "failed", text: DOWN };
    }
    if (i.planKey !== i.currentPlan) {
      try {
        const r = await call("changePlan", { body: { plan_key: i.planKey } as never, screenId: SCREEN });
        if (!r.ok) return failure(r, PLAN_PREFIX);
      } catch {
        return { kind: "failed", text: PLAN_PREFIX + DOWN };
      }
    }
    return { kind: "ok", retried: done.current.retried };
  };
}
