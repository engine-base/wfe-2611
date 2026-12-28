// 運営：運営の記録（/ops/audit・K-2033）の試験の道具と答えの見本（ブラウザの試験と画面の外の試験の両方が読む）。
//   ops-mock.ts（運営のログインと外枠）の後ろに、口 listOpsAudit の差し替えを足す。答えの形は 11_tickets/K-2033.md の「口」。
//   名前と字は下絵（features/V2/ops-audit/sample.ts）と同じ。今は 2026-12-27 12:00（日本時間）
import type { Page, Route } from "@playwright/test";
import { uid } from "./ops-answers";

export const AUDIT_NOW = new Date("2026-12-27T03:00:00Z");
export const AUDIT_PATH = "/ops/audit";
export const MINATO = uid(20331);

const place = { workspace_id: MINATO, workspace_name: "合同会社ミナト企画", workspace_open: true };
const none = { target_label: null, reason: null, from_man: null, to_man: null };

export const AUDIT_A = {
  logs: [
    {
      ...none,
      ...place,
      id: uid(203301),
      at: "2026-12-26T00:10:00.000Z",
      actor_name: "佐藤 花子",
      action: "peek.read",
      action_label: "中の 1 件を開いた",
      reason: "止まった実行の調べ",
    },
    {
      ...none,
      id: uid(203302),
      at: "2026-12-22T02:00:00.000Z",
      actor_name: "高本 聖斗",
      workspace_id: null,
      workspace_name: null,
      workspace_open: false,
      action: "disclosure.publish",
      action_label: "開示資料の版を出した",
      target_label: "第 7 版",
    },
    {
      ...none,
      id: uid(203303),
      at: "2025-12-09T01:00:00.000Z",
      actor_name: null,
      workspace_id: uid(20332),
      workspace_name: "佐々木 恵",
      workspace_open: false,
      action: "llm.limit_set",
      action_label: "AI の使用量の上限を変えた",
      from_man: 50,
      to_man: 80,
      reason: "増やす相談",
    },
  ],
  logs_total: 3,
  logs_next: null as string | null,
  security: [
    {
      ...place,
      id: uid(203311),
      at: "2026-12-25T23:02:00.000Z",
      kind: "login_locked",
      label: "ログインに続けて失敗",
      person_name: "山田 健二",
      handled: "ログインをしばらく止めた（自動）",
      state: "done",
    },
    {
      ...place,
      id: uid(203312),
      at: "2026-12-24T13:40:00.000Z",
      kind: "pwned_check_unavailable",
      label: "漏れたパスワードの照合が使えない間の登録",
      person_name: null,
      handled: "運営が本人に確かめる",
      state: "waiting",
    },
  ],
  security_waiting: 1,
  security_next: null as string | null,
  people: [
    {
      member_id: uid(203321),
      name: "高本 聖斗",
      caps: [
        "inquiry",
        "peek",
        "money",
        "stop",
        "notice",
        "distribute",
        "plan_propose",
        "plan_decide",
        "ops_people",
      ],
      is_self: true,
    },
    { member_id: uid(203322), name: "鈴木 一郎", caps: ["money", "plan_propose"], is_self: false },
  ],
};
export type AuditA = typeof AUDIT_A;

export const AUDIT_EMPTY: AuditA = {
  ...AUDIT_A,
  logs: [],
  logs_total: 0,
  security: [],
  security_waiting: 0,
  people: AUDIT_A.people.slice(0, 1),
};
/** 続きが在る（全部で 4 行・いま 3 行） */
export const AUDIT_MORE: AuditA = { ...AUDIT_A, logs_total: 4, logs_next: "bmV4dA" };
/** 続きの 1 行（part=log） */
export const AUDIT_NEXT: AuditA = {
  ...AUDIT_EMPTY,
  people: [],
  logs: [{ ...AUDIT_A.logs[1]!, id: uid(203309), at: "2025-11-01T00:00:00.000Z", target_label: "第 1 版" }],
  logs_total: 4,
};

export type AuditReply = { status: number; body: unknown };
export interface AuditMock {
  queries: URLSearchParams[];
  on: (q: URLSearchParams) => AuditReply;
}
export async function mockAudit(page: Page): Promise<AuditMock> {
  const m: AuditMock = { queries: [], on: () => ({ status: 200, body: { data: AUDIT_A } }) };
  const cors = { "access-control-allow-origin": "*", "access-control-allow-headers": "*" };
  await page.route(/\/api\/v1\/ops\/audit(\?|$)/, async (route: Route) => {
    if (route.request().method() === "OPTIONS") return route.fulfill({ status: 204, headers: cors, body: "" });
    const q = new URL(route.request().url()).searchParams;
    m.queries.push(q);
    const r = m.on(q);
    await route.fulfill({
      status: r.status,
      headers: cors,
      contentType: "application/json",
      body: JSON.stringify(r.body),
    });
  });
  return m;
}
