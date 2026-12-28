// K-2019「自分のAI の仕事（取り込みの下書き・止まっている件の案）・付ける・渡す・配るもの」の試験の土台（ledger-records.harness.ts の続き）。
//   PC（Bridge）は本物の印で置く：生きている PC のセッション（app.account_pc_live が true）を DB に直に作り、印を x-bridge-session に載せて
//   PC の口 submitLedgerAiResult（POST /api/v1/bridge/jobs/:id/ledger-result）を叩く。仕事を「取った」形は DB に直に書く（取る口は K-62 の物）。
//   自分のAI は呼ばない（AI の答えは試験が決めた JSON を PC として返す）。
// テストはチケットを作る人が書き、実装する人は変えない（D-128.125）。実装の前に流して赤を確かめない（D-128.143）。
import { createHash, randomBytes, randomUUID } from "node:crypto";
import type { Person } from "../fixture.js";
import { W, f, one, type J, type Ledger } from "./ledger-records.harness.js";

type Who = Person | null;
const head = (who: Who) => (who ? { headers: who.auth } : {});

export const requestDraft = (who: Who, body: unknown) => f.req("POST", "/record-import-drafts", { body, ...head(who) });
export const getDraft = (who: Who, id: string) => f.req("GET", `/record-import-drafts/${id}`, head(who));
export const requestAdvice = (who: Who, body: unknown) => f.req("POST", "/record-advice", { body, ...head(who) });
export const resolveAdvice = (who: Who, id: string, body: unknown) =>
  f.req("POST", `/record-advice/${id}/resolve`, { body, ...head(who) });
export const linkTicket = (who: Who, id: string, body: unknown) =>
  f.req("POST", `/records/${id}/tickets`, { body, ...head(who) });
export const unlinkTicket = (who: Who, id: string, ticket: string) =>
  f.req("DELETE", `/records/${id}/tickets/${ticket}`, head(who));
export const setShares = (who: Who, id: string, body: unknown) =>
  f.req("PUT", `/records/${id}/shares`, { body, ...head(who) });
export const setDispatch = (who: Who, stage: string, body: unknown) =>
  f.req("PUT", `/record-stages/${stage}/dispatch`, { body, ...head(who) });
export const submitResult = (job: string, body: unknown, headers: Record<string, string> | null) =>
  f.req("POST", `/bridge/jobs/${job}/ledger-result`, { body, headers: headers ?? {} });

export interface Pc {
  sessionId: string;
  headers: Record<string, string>;
}
/** その人の PC（Bridge）を、印つきで 1 つ作る。既定は生きている物。quiet は最後の知らせが 3 分前（つながっていない扱い） */
export async function pc(p: Person, o: { quiet?: boolean } = {}): Promise<Pc> {
  const token = `kpc_${randomBytes(32).toString("base64url")}`;
  const hash = createHash("sha256").update(token).digest("hex");
  const sessionId = (
    await one<{ id: string }>(
      `insert into sessions (tenant_id, member_id, kind_id, auth_session_id, device_token_hash, alive_at, last_seen_at)
       values ($1, $2, 'bridge', $3, $4, now() - $5::interval, now() - $5::interval) returning id`,
      [p.tenantId, p.id, `pc-${randomUUID()}`, hash, o.quiet ? "3 minutes" : "0 seconds"],
    )
  ).id;
  return { sessionId, headers: { "x-bridge-session": token } };
}
/** その人の PC を全部つながっていない形にする（試験の後片付け・「つながっていない」の準備） */
export const unplug = (p: Person) =>
  f.admin.query("update sessions set revoked_at = now(), revoke_reason_id = 'logout' where member_id = $1 and kind_id = 'bridge'", [
    p.id,
  ]);

export interface TaskRow {
  id: string;
  kind: string;
  state: string;
  job_id: string | null;
  record_id: string | null;
  ticket_id: string | null;
  result: J | null;
}
/** その台帳の、その種類の一番新しい仕事の行 */
export const taskOf = (l: Ledger, kind: "import_draft" | "advice") =>
  one<TaskRow>(
    `select id, kind, state, job_id, record_id, ticket_id, result from ledger_ai_tasks
      where definition_id = $1 and kind = $2 order by created_at desc, id desc limit 1`,
    [l.id, kind],
  );
export const tasks = async (l: Ledger): Promise<number> =>
  Number((await one<{ n: string }>("select count(*) as n from ledger_ai_tasks where definition_id = $1", [l.id])).n);
export const jobRow = (id: string) =>
  one<{ kind: string; state_id: string; prompt: string; member_id: string; task: string | null }>(
    "select kind, state_id, prompt, member_id, ledger_ai_task_id as task from bridge_jobs where id = $1",
    [id],
  );
export const jobs = async (): Promise<number> =>
  Number(
    (await one<{ n: string }>("select count(*) as n from bridge_jobs where tenant_id = $1 and kind = 'ledger_ai'", [W.tenantId]))
      .n,
  );
/** 積まれた仕事を、その PC が取った形にする（running） */
export const take = (job: string, by: Pc) =>
  f.admin.query(
    "update bridge_jobs set state_id = 'running', taken_session_id = $2, started_at = now() where id = $1",
    [job, by.sessionId],
  );
/** 仕事と下書き・案の行を、作ってから n 分たった形にする */
export const age = (task: string, minutes: number) =>
  f.admin.query(
    `update ledger_ai_tasks set created_at = now() - make_interval(mins => $2::int),
                                updated_at = now() - make_interval(mins => $2::int) where id = $1`,
    [task, minutes],
  );

/** 顧客リスト（列 4 つ・8 行。3 行目と 6 行目・4 行目と 8 行目が同じ会社） */
export const LIST = {
  file_name: "顧客リスト_2026.csv",
  columns: ["会社名", "担当", "電話", "最後に連絡した日"],
  rows: [
    ["あおば製作所", "青木様", "03-0000-0001", "12/10"],
    ["さくら設計事務所", "桜井様", "03-0000-0002", "11/28"],
    ["北浜ロジスティクス", "北村様", "06-0000-0003", "12/03"],
    ["大地フーズ", "大野様", "092-000-0004", "11/20"],
    ["ひかり印刷", "光岡様", "03-0000-0005", "11/12"],
    ["（株）北浜ロジスティクス", "北村様", "０６−００００−０００３", "11/02"],
    ["やまと不動産", "大和様", "045-000-0006", "10/30"],
    ["大地フーズ株式会社", "大野様", "092-000-0004", "10/01"],
  ],
} as const;
/** 自分のAI の答え（下書き 6 件・うち 2 件は 2 行をまとめた物）。lines は 1 から数えた行の番号 */
export const AI_DRAFT = {
  found: ["会社名", "担当", "電話", "最後に連絡した日"],
  rows: [
    { title: "あおば製作所", note: "担当 青木様 · 最後に連絡した日 12/10", lines: [1] },
    { title: "北浜ロジスティクス", note: "担当 北村様 · 最後に連絡した日 12/03（2 行をまとめた）", lines: [3, 6] },
    { title: "さくら設計事務所", note: "担当 桜井様 · 最後に連絡した日 11/28", lines: [2] },
    { title: "大地フーズ", note: "担当 大野様 · 最後に連絡した日 11/20（2 行をまとめた）", lines: [4, 8] },
    { title: "ひかり印刷", note: "担当 光岡様 · 最後に連絡した日 11/12", lines: [5] },
    { title: "やまと不動産", note: "担当 大和様 · 最後に連絡した日 10/30", lines: [7] },
  ],
  ai_note: "顧客リストの 8 行のうち 2 組（4 行）は、同じ会社でした。まとめて 6 件の下書きにする案です。",
} as const;

/** 下書きを頼んで、PC が取った所まで進める。返すのは下書きの id・仕事の id・PC */
export async function draftRunning(who: Person, l: Ledger): Promise<{ draft: string; job: string; by: Pc }> {
  const by = await pc(who);
  const r = await requestDraft(who, { ledger_id: l.id, ...LIST });
  if (r.status !== 201) throw new Error(`下書きを頼めなかった（${r.status}）`);
  const draft = String(((await r.clone().json()) as { data: J }).data["id"]);
  const job = String((await taskOf(l, "import_draft")).job_id);
  await take(job, by);
  return { draft, job, by };
}
/** 案を頼んで、PC が取った所まで進める */
export async function adviceRunning(who: Person, l: Ledger): Promise<{ task: string; job: string; by: Pc }> {
  const by = await pc(who);
  const r = await requestAdvice(who, { ledger_id: l.id });
  if (r.status !== 201) throw new Error(`案を頼めなかった（${r.status}）`);
  const t = await taskOf(l, "advice");
  await take(String(t.job_id), by);
  return { task: t.id, job: String(t.job_id), by };
}
/** 案が出た所まで進める（止まっている件 record に、assignee に配る案）。返すのは案の id */
export async function adviceReady(who: Person, l: Ledger, record: string, assignee: Person, title = "再提案を送る"): Promise<string> {
  const { task, job, by } = await adviceRunning(who, l);
  const r = await submitResult(
    job,
    { result: { record_id: record, text: "12 日止まっています。再提案を配りますか？", ask: "再提案を送るか、次の段階へ進めます", title, assignee_id: assignee.id } },
    by.headers,
  );
  if (r.status !== 200) throw new Error(`案を返せなかった（${r.status}）`);
  return task;
}

/** 取引先のグループを 1 つ置く（届け先は g1） */
export const guestGroup = async (name: string, tenantId = W.tenantId, scope = W.g1): Promise<string> =>
  (
    await one<{ id: string }>(
      "insert into guest_groups (tenant_id, name, request_scope_id) values ($1, $2, $3) returning id",
      [tenantId, `${name} ${randomUUID().slice(0, 6)}`, scope],
    )
  ).id;
/** 取引先の人を、そのグループに入れて置く */
export async function guestIn(group: string, name: string): Promise<Person> {
  const p = await f.person(W.tenantId, W.root, { name });
  await f.admin.query(
    "insert into tenant_memberships (tenant_id, member_id, auth_user_id, role, status) values ($1, $2, null, 'requester', 'active')",
    [W.tenantId, p.id],
  );
  await f.admin.query("insert into guest_group_members (tenant_id, guest_group_id, member_id) values ($1, $2, $3)", [
    W.tenantId,
    group,
    p.id,
  ]);
  return p;
}
/** AI社員・分身を 1 人置く（返すのは id） */
export const bot = async (kind: "ai_employee" | "clone", name: string, tenantId = W.tenantId, scope = W.g1): Promise<string> =>
  (
    await one<{ id: string }>(
      "insert into members (tenant_id, scope_id, kind_id, display_name) values ($1, $2, $3, $4) returning id",
      [tenantId, scope, kind, name],
    )
  ).id;
/** チケットの行（題・担当・グループ） */
export const ticketRow = (id: string) =>
  one<{ title: string; assignee: string | null; scope: string; deleted: boolean }>(
    "select title, assignee_member_id as assignee, scope_id as scope, deleted_at is not null as deleted from tickets where id = $1",
    [id],
  );
export const ticketCount = async (): Promise<number> =>
  Number((await one<{ n: string }>("select count(*) as n from tickets where tenant_id = $1", [W.tenantId])).n);
/** 段階の rules（配るもののほかの鍵が残るかを見る） */
export const rulesOf = async (stage: string): Promise<J> =>
  (await one<{ rules: J | null }>("select rules from ledger_stages where id = $1", [stage])).rules ?? {};
/** 設定の値を会社の行で置く（K-2018 の表 ledger_limits。返した関数で戻す） */
export async function setting(key: "record_stuck_days" | "record_list_max" | "record_import_max", value: number): Promise<() => Promise<void>> {
  const id = (
    await one<{ id: string }>("insert into ledger_limits (tenant_id, key, value) values ($1, $2, $3) returning id", [
      W.tenantId,
      key,
      value,
    ])
  ).id;
  return async () => void (await f.admin.query("delete from ledger_limits where id = $1", [id]));
}
