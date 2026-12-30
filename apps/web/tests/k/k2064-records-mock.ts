// K-2064「台帳の 1 件を足す・直接編集」の画面の試験の作り物の口。k2019-records-mock.ts の口の上に、次の 3 つを足す（ほかは k2019 の口がそのまま答える）：
//   POST  /api/v1/records       ← { ledger_id, title, stage_id, owner_id?, amount?, body?, data? } → 201 { data: Detail }（createLedgerRecord）
//   PATCH /api/v1/records/:id   ← { version, 変える欄 } → 200 { data: Detail }（updateLedgerRecord。data の null はその項目を消す）
//   GET   /api/v1/members       → メンバー（listMembers。使えない人も混ぜて返す）
//   口の振る舞いそのもの（見える範囲・値の種類・版・番号）は口の試験 apps/api/test/features/V2/ledger-records-*.test.ts が持つ
import type { Page, Route } from "@playwright/test";
import {
  DEALS,
  SATO,
  TAKA,
  detailOf,
  mockRecords,
  record,
  type FieldApi,
  type LedgerApi,
  type RecordApi,
  type RecordsMock,
  type RecordsMockOptions,
  type Reply,
} from "./k2019-records-mock";

const fid = (n: number): string => `f1e1d000-0000-4000-8000-${String(n).padStart(12, "0")}`;
export const F_SOURCE = fid(51);
export const F_LINK = fid(52);
export const F_HELPER = fid(53);
const extra = (position: number, id: string, name: string, o: Partial<FieldApi>): FieldApi => ({
  id,
  key: `k_${position}`,
  name,
  type: "text",
  required: false,
  options: null,
  role: null,
  position,
  ...o,
});
/** 案件に、選択（選び肢つき）・リンク・担当でない「メンバー」の項目を足した台帳 */
export const DEALS_WIDE: LedgerApi = {
  ...DEALS,
  fields: [
    ...DEALS.fields,
    extra(6, F_SOURCE, "出どころ", { type: "select", options: ["紹介", "問い合わせ"] }),
    extra(7, F_LINK, "置き場", { type: "link" }),
    extra(8, F_HELPER, "手伝う人", { type: "member" }),
  ],
};
const person = (p: { id: string; name: string }, o: Record<string, unknown> = {}) => ({
  id: p.id,
  display_name: p.name,
  kind_id: "human",
  role_id: "member",
  deleted_at: null,
  suspended_at: null,
  ...o,
});
const MEMBERS = [
  person(TAKA),
  person(SATO),
  person({ id: "11111111-0000-4000-8000-000000000003", name: "止めた 人" }, { suspended_at: "2026-09-01T00:00:00Z" }),
];

export interface WriteMock {
  m: RecordsMock;
  creates: { body: Record<string, unknown>; key: string | undefined }[];
  updates: { id: string; body: Record<string, unknown> }[];
  memberReads: number;
  /** 次の答え（1 回ずつ使う）。"cut" は網が切れた形 */
  createNext: (Reply | "cut")[];
  updateNext: Reply[];
  membersNext: Reply[];
}
const json = (route: Route, r: Reply) =>
  route.fulfill({ status: r.status, contentType: "application/json", body: JSON.stringify(r.body) });
/** 口の体（owner_id・amount・data・title・body）を 1 件に写す */
function apply(r: RecordApi, b: Record<string, unknown>): RecordApi {
  const data = { ...r.data, ...((b["data"] as Record<string, unknown> | undefined) ?? {}) };
  const owner = [TAKA, SATO].find((p) => p.id === b["owner_id"]) ?? null;
  return {
    ...r,
    ...("title" in b ? { title: String(b["title"]) } : {}),
    ...("owner_id" in b ? { owner } : {}),
    ...("amount" in b ? { amount: b["amount"] as number | null } : {}),
    data: Object.fromEntries(Object.entries(data).filter(([, v]) => v !== null)),
  };
}

export async function mockWrites(page: Page, o: RecordsMockOptions = {}): Promise<WriteMock> {
  const m = await mockRecords(page, o);
  const w: WriteMock = {
    m,
    creates: [],
    updates: [],
    memberReads: 0,
    createNext: [],
    updateNext: [],
    membersNext: [],
  };
  const bodies: Record<string, string> = {};
  await page.route(/\/api\/v1\/members(\?.*)?$/, async (route) => {
    if (route.request().method() !== "GET") return route.fallback();
    w.memberReads += 1;
    return json(route, w.membersNext.shift() ?? { status: 200, body: { data: MEMBERS, meta: {} } });
  });
  await page.route(/\/api\/v1\/records(\/[^/?]+)?(\?.*)?$/, async (route) => {
    const req = route.request();
    const target = new URL(req.url()).pathname.split("/").pop()!;
    if (req.method() === "POST" && target === "records") {
      const body = req.postDataJSON() as Record<string, unknown>;
      w.creates.push({ body, key: req.headers()["idempotency-key"] });
      await m.gate;
      const forced = w.createNext.shift();
      if (forced === "cut") return route.abort();
      if (forced) return json(route, forced);
      const l = m.ledgers.find((x) => x.id === body["ledger_id"])!;
      const made = apply({ ...record(l, "", "lead"), stage_id: String(body["stage_id"]) }, body);
      m.rows[l.id] = [made, ...(m.rows[l.id] ?? [])];
      return json(route, { status: 201, body: { data: detailOf(made, { body: String(body["body"] ?? "") }) } });
    }
    if (req.method() === "PATCH") {
      const body = req.postDataJSON() as Record<string, unknown>;
      w.updates.push({ id: target, body });
      await m.gate;
      const forced = w.updateNext.shift();
      if (forced) return json(route, forced);
      const cur = Object.values(m.rows)
        .flat()
        .find((r) => r.id === target)!;
      const next = { ...apply(cur, body), version: cur.version + 1 };
      m.rows[cur.ledger_id] = m.rows[cur.ledger_id]!.map((r) => (r.id === cur.id ? next : r));
      if ("body" in body) bodies[target] = String(body["body"]);
      const more = target in bodies ? { body: bodies[target] } : {};
      return json(route, { status: 200, body: { data: detailOf(next, more) } });
    }
    return route.fallback();
  });
  return w;
}
