// K-2019「台帳の 1 件（ledger_records）の口」の試験の共通の土台（本物の Postgres・本物の口の入口・偽の画面のログイン）。
//   行（it）は葉ごとの試験のファイル（ledger-records-read / -write / -move / -import .test.ts）にある。行 ID は 11_tickets/K-2019.md の行の表と 1 対 1。
//   口の振る舞い（apps/api/src/hooks/ledger-records.ts の register）は、準備では読まず最初の要求の前に 1 回だけ読む（F3/leaf-hooks.ts・answer=8f745003d023）。
//   台帳の形（定義・段階・項目）は K-2018 の持ち物。ここでは今ある表（ledger_definitions・ledger_stages・ledger_fields）に直に置く。
//     K-2018（11_tickets/K-2018.md）に合わせた形：終わりの段＝ ledger_stages.is_done（K-2018 の migration が足す列）／
//     項目の種類＝ ledger_fields.data_type_id の text・money・percent・select・member・date・link の 7 つ。
//     口でやり取りする追加項目の値（data）の鍵は、項目の id（K-2018 の LedgerField.id）。表の data の鍵は ledger_fields.key のまま。
//   台帳の 1 件・人・役は DB に直に置く（口の準備に口を使わない）。時刻は眠らずに now() からずらして置く。
// テストはチケットを作る人が書き、実装する人は変えない（D-128.125）。実装の前に流して赤を確かめない（D-128.143）。
import { afterAll, beforeAll, vi } from "vitest";
import type pg from "pg";
import { withTenant, type TenantContext } from "@kaname/db/context";
import { leafHooks } from "../F3/leaf-hooks.js";
import { makeFixture, type Fixture, type Person } from "../fixture.js";

// ---- 決めた番号と文（11_tickets/K-2019.md の「前提と制約」の表）----
export const REC_NO_TITLE = "E-REC-001";
export const REC_CONTROL = "E-REC-002";
export const REC_DATA_KEY = "E-REC-003";
export const REC_DATA_VALUE = "E-REC-004";
export const REC_OWNER = "E-REC-005";
export const REC_STAGE = "E-REC-006";
export const REC_VERSION = "E-REC-020";
export const REC_SAME_STAGE = "E-REC-021";
export const REC_NO_STAGES = "E-REC-022";
export const REC_NO_PC = "E-REC-030";
export const REC_BUSY = "E-REC-031";
export const REC_DRAFT_GONE = "E-REC-032";
export const REC_NO_STUCK = "E-REC-033";
export const REC_ADVICE_GONE = "E-REC-034";
export const REC_NO_TICKET = "E-REC-040";
export const REC_LINKED = "E-REC-041";
export const REC_NO_GROUP = "E-REC-050";
export const REC_NO_DISPATCH = "E-REC-051";
export const TEXT: Readonly<Record<string, string>> = {
  [REC_NO_TITLE]: "名前を入れてください",
  [REC_CONTROL]: "名前に改行などの制御文字は使えません",
  [REC_DATA_KEY]: "この台帳に無い項目があります。台帳の形を確かめてください",
  [REC_DATA_VALUE]: "項目の値が種類に合いません。数・日付・人を確かめてください",
  [REC_OWNER]: "担当にできる人が見つかりませんでした。メンバーを選び直してください",
  [REC_STAGE]: "この台帳に無い段階です。段階を選び直してください",
  [REC_VERSION]: "ほかの人が先に変えました。読み直してから、もう一度やり直してください",
  [REC_SAME_STAGE]: "もうその段階です",
  [REC_NO_STAGES]: "この台帳にはまだ段階がありません。先に台帳の形で段階を決めてください",
  [REC_NO_PC]: "PC がつながると自分のAI が読めます。PC をつないでから、もう一度お試しください",
  [REC_BUSY]: "自分のAI がいま作っています。少し待ってから読み直してください",
  [REC_DRAFT_GONE]: "この下書きはもう使えません。リストを入れ直してください",
  [REC_NO_STUCK]: "止まっているものはありません",
  [REC_ADVICE_GONE]: "この案はもうありません。読み直してください",
  [REC_NO_TICKET]: "チケットが見つかりませんでした。番号を確かめてください",
  [REC_LINKED]: "そのチケットはもう付いています",
  [REC_NO_GROUP]: "渡す先のグループが見つかりませんでした。選び直してください",
  [REC_NO_DISPATCH]: "この段階に無い配るものがあります。読み直してください",
};
/** 一覧で返す上限の初めの値（K-2018 の表 ledger_limits の record_list_max。これを超える分は切って meta.truncated が true） */
export const LIST_MAX = 500;
/** 1 回に取り込める行の数の初めの値（K-2018 の表 ledger_limits の record_import_max） */
export const IMPORT_MAX = 500;
/** 止まっていると数える日数の初めの値（K-2018 の表 ledger_limits の record_stuck_days。段階に入ってからの日本時間の日の差） */
export const STUCK_DAYS = 7;
/** 一覧の 1 件の鍵（この 16 個ちょうど。tenant_id・scope_id・created_by・deleted_at などの表の列は出さない） */
export const ROW_KEYS = [
  "amount",
  "can_edit",
  "created_at",
  "data",
  "id",
  "ledger_id",
  "mine",
  "number",
  "occurred_on",
  "owner",
  "stage_entered_at",
  "stage_id",
  "stuck_days",
  "title",
  "updated_at",
  "version",
] as const;
/** 1 件の中身の鍵（一覧の 16 個に 8 個を足した 24 個ちょうど） */
export const DETAIL_KEYS = [...ROW_KEYS, "advice", "body", "can_delete", "log", "next", "read_only", "shares", "tickets"].sort();
/** 一覧の meta の鍵（13 個ちょうど） */
export const META_KEYS = [
  "advice",
  "advice_state",
  "amount_total",
  "can_add",
  "count",
  "import_max",
  "ledger_counts",
  "limit",
  "shared",
  "stuck_after_days",
  "summary",
  "truncated",
  "wide",
];
/** 取り込みの下書きの鍵（9 個ちょうど） */
export const DRAFT_KEYS = ["ai_note", "file_name", "found", "id", "ledger_id", "line_count", "merged", "rows", "state"];
/** この件の動きの 1 行の鍵 */
export const LOG_KEYS = ["actor_name", "at", "from_stage_id", "kind", "note", "to_stage_id"];
export const OPS = [
  "listLedgerRecords",
  "getLedgerRecord",
  "createLedgerRecord",
  "updateLedgerRecord",
  "moveLedgerRecordStage",
  "deleteLedgerRecord",
  "importLedgerRecords",
  "requestLedgerImportDraft",
  "getLedgerImportDraft",
  "requestLedgerAdvice",
  "resolveLedgerAdvice",
  "linkLedgerRecordTicket",
  "unlinkLedgerRecordTicket",
  "setLedgerRecordShares",
  "setLedgerStageDispatch",
  "submitLedgerAiResult",
] as const;
/** 404 と 409 の体は error と code だけ（在るかを漏らさない） */
export const BARE = ["code", "error"];

export let f: Fixture;
export interface Ledger {
  id: string;
  scope: string;
  /** 段階の id（並びの順）。鍵は lead・talk・offer・won・lost（won と lost が終わりの段） */
  stage: Record<"lead" | "talk" | "offer" | "won" | "lost", string>;
  /** 項目の id。鍵は表の ledger_fields.key（customer・amount・chance・source・owner・proposed・partner・site） */
  field: Record<FieldKey, string>;
}
export type FieldKey = "customer" | "amount" | "chance" | "source" | "owner" | "proposed" | "partner" | "site";
export interface World {
  tenantId: string;
  root: string;
  g1: string; // 営業（root の下）
  g2: string; // 経理（root の下）
  admin: Person; // 会社の管理者（tenant_memberships.role admin）
  manager: Person; // g1 のマネージャー（scope_memberships.role manager）
  editor: Person; // g1 の席・ledger_records の edit の権限を持つ人
  mate: Person; // g1 の席のメンバー（自分の担当だけ見える）
  mate2: Person; // g1 の席のもう 1 人のメンバー
  other: Person; // g2 の席（g1 は見えない）
  viewer: Person; // g1 の席・会社の役が閲覧のみ（viewer）
  guest: Person; // g1 の席・会社の役が依頼する人（requester）
  deals: Ledger; // g1 の台帳「案件」
  bills: Ledger; // g2 の台帳「請求」
  tenantB: string; // 別の会社
  outsider: Person; // 別の会社の管理者
  dealsB: Ledger; // 別の会社の台帳
}
export let W: World;

export type J = Record<string, unknown>;
export const json = async (r: Response): Promise<J> => (await r.clone().json()) as J;
export const rowsOf = (j: J): J[] => (j["data"] as J[] | undefined) ?? [];
export const rowOf = (j: J): J => (j["data"] as J | undefined) ?? {};
export const metaOf = (j: J): J => (j["meta"] as J | undefined) ?? {};
export const codeOf = async (r: Response): Promise<string> => String((await json(r))["code"]);
export const fieldsOf = (j: J): string[] => ((j["details"] as { field: string }[] | undefined) ?? []).map((d) => d.field);
export const one = async <R = J>(sql: string, p: unknown[] = []): Promise<R> =>
  (await f.admin.query(sql, p)).rows[0] as R;
export const num = async (sql: string, p: unknown[] = []): Promise<number> =>
  Number((await one<{ n: string }>(sql, p)).n);
const ctxOf = (p: Person): TenantContext => ({ tenantId: p.tenantId, userId: p.id, role: "member", stepUpAt: null });
/** 行の守りの中（アプリの接続・その人の文脈）で SQL を流す（口を通さない DB の 2 層目の確かめ） */
export const asMember = async <R = J>(p: Person, sql: string, args: unknown[] = []): Promise<R[]> =>
  withTenant(f.pool as pg.Pool, ctxOf(p), async (cl) => (await cl.query(sql, args)).rows as R[]);
/** 口の外に出る行（console）を、流している間だけ集める */
export async function logsOf(run: () => Promise<void>): Promise<string> {
  const out: string[] = [];
  const kinds = ["log", "info", "warn", "error", "debug"] as const;
  const spies = kinds.map((k) =>
    vi.spyOn(console, k).mockImplementation((...a: unknown[]) => void out.push(a.map(String).join(" "))),
  );
  await run().finally(() => spies.forEach((s) => s.mockRestore()));
  return out.join("\n");
}

// ---- 口を叩く ----
type Who = Person | null;
const head = (who: Who) => (who ? { headers: who.auth } : {});
export const listRecords = (who: Who, q: string) => f.req("GET", `/records${q}`, head(who));
export const listOf = (who: Who, l: Ledger) => listRecords(who, `?ledger_id=${l.id}`);
export const getRecord = (who: Who, id: string) => f.req("GET", `/records/${id}`, head(who));
export const createRecord = (who: Who, body: unknown) => f.req("POST", "/records", { body, ...head(who) });
export const patchRecord = (who: Who, id: string, body: unknown) =>
  f.req("PATCH", `/records/${id}`, { body, ...head(who) });
export const moveRecord = (who: Who, id: string, body: unknown) =>
  f.req("POST", `/records/${id}/stage`, { body, ...head(who) });
export const deleteRecord = (who: Who, id: string) => f.req("DELETE", `/records/${id}`, head(who));
export const importRecords = (who: Who, body: unknown) => f.req("POST", "/records/import", { body, ...head(who) });

// ---- 種を置く（管理の接続で直に）----
const STAGE_SEED = [
  ["lead", "リード", false],
  ["talk", "商談", false],
  ["offer", "提案", false],
  ["won", "受注", true],
  ["lost", "失注", true],
] as const;
/** 項目（鍵・名前・種類）。K-2018 の役の印（ledger_fields.role_id）が amount の項目は 1 件の金額の列に、owner の項目は担当の列に結ぶ（data では受けない） */
const ROLE_OF: Readonly<Record<string, string>> = { amount: "amount", owner: "owner" };
const FIELD_SEED = [
  ["customer", "顧客", "text"],
  ["amount", "金額", "money"],
  ["chance", "確度", "percent"],
  ["source", "出どころ", "select"],
  ["owner", "担当", "member"],
  ["proposed", "提案日", "date"],
  ["partner", "相手の担当", "member"],
  ["site", "サイト", "link"],
] as const;
/** 台帳を 1 つ置く（段階 5 つ・項目 8 つ）。stages が false なら段階を置かない */
export async function seedLedger(tenantId: string, scope: string, name: string, stages = true): Promise<Ledger> {
  const id = (
    await one<{ id: string }>(
      "insert into ledger_definitions (tenant_id, scope_id, name) values ($1, $2, $3) returning id",
      [tenantId, scope, name],
    )
  ).id;
  const stage = {} as Ledger["stage"];
  for (const [i, [key, label, done]] of (stages ? STAGE_SEED : []).entries())
    stage[key] = (
      await one<{ id: string }>(
        `insert into ledger_stages (tenant_id, definition_id, key, label, order_no, is_done)
         values ($1, $2, $3, $4, $5, $6) returning id`,
        [tenantId, id, key, label, i + 1, done],
      )
    ).id;
  const field = {} as Ledger["field"];
  for (const [i, [key, label, type]] of FIELD_SEED.entries())
    field[key] = (
      await one<{ id: string }>(
        `insert into ledger_fields (tenant_id, definition_id, key, label, data_type_id, required, order_no, role_id)
         values ($1, $2, $3, $4, $5, $6, $7, $8) returning id`,
        [tenantId, id, key, label, type, key === "customer", i + 1, ROLE_OF[key] ?? null],
      )
    ).id;
  return { id, scope, stage, field };
}
export interface SeedRecord {
  title: string;
  stage?: keyof Ledger["stage"];
  /** 段階なし（K-2018 の形の保存で段階が消えた 1 件）で置く */
  noStage?: boolean;
  owner?: Person | null;
  amount?: number | null;
  data?: J;
  body?: string;
  deleted?: boolean;
  /** 今の段階に入ってからの日数（日本時間の日の差がこの数になる時刻を置く） */
  daysInStage?: number;
  /** 作った時刻を今から何分前にするか（並びを決めるため） */
  minutesAgo?: number;
}
/** 台帳の 1 件を DB に直に置く。番号は、その台帳の今の一番大きい番号の次 */
export async function seedRecord(l: Ledger, o: SeedRecord): Promise<string> {
  const tenant = (await one<{ t: string }>("select tenant_id as t from ledger_definitions where id = $1", [l.id])).t;
  return (
    await one<{ id: string }>(
      `insert into ledger_records (tenant_id, scope_id, definition_id, stage_id, title, seq_no, assignee_id, amount, data, body,
                                   deleted_at, stage_entered_at, created_at)
       values ($1, $2, $3, $4, $5,
               (select coalesce(max(seq_no), 0) + 1 from ledger_records where definition_id = $3),
               $6, $7, $8::jsonb, $9, case when $10::boolean then now() else null end,
               now() - make_interval(days => $11::int), now() - make_interval(mins => $12::int))
       returning id`,
      [
        tenant,
        l.scope,
        l.id,
        o.noStage === true ? null : l.stage[o.stage ?? "lead"],
        o.title,
        o.owner?.id ?? null,
        o.amount ?? null,
        JSON.stringify(o.data ?? {}),
        o.body ?? "",
        o.deleted === true,
        o.daysInStage ?? 0,
        o.minutesAgo ?? 0,
      ],
    )
  ).id;
}
/** 行を DB から直に読む（消した行も） */
export const dbRow = (id: string) =>
  one<{
    title: string;
    seq_no: number;
    stage_id: string | null;
    assignee_id: string | null;
    amount: string | null;
    occurred_on: string | null;
    data: J;
    body: string;
    version: number;
    scope_id: string;
    deleted: boolean;
  }>(
    `select title, seq_no, stage_id, assignee_id, amount::text as amount, occurred_on::text as occurred_on, data, body, version,
            scope_id, deleted_at is not null as deleted
       from ledger_records where id = $1`,
    [id],
  );
/** 証跡の行（その会社・その操作・その相手）。新しい順 */
export const audits = async (action: string, targetId: string): Promise<{ payload: J; actor: string | null }[]> =>
  (
    await f.admin.query<{ payload: J; actor: string | null }>(
      `select payload, actor_member_id as actor from audit_events
        where action = $1 and target_type = 'ledger_records' and target_id = $2 order by created_at desc, id desc`,
      [action, targetId],
    )
  ).rows;
/** その操作の証跡を書く所で落とす（返した関数で戻す） */
export async function breakAudit(tenantId: string, action: string): Promise<() => Promise<void>> {
  const name = `k2019_break_${Math.random().toString(36).slice(2, 9)}`;
  await f.admin.query(
    "create or replace function public.k2019_break() returns trigger language plpgsql as $$ begin raise exception 'k2019 試験が起こした失敗'; end $$",
  );
  await f.admin.query(
    `create trigger ${name} before insert on audit_events for each row
       when (new.tenant_id = '${tenantId}'::uuid and new.action = '${action}') execute function public.k2019_break()`,
  );
  return async () => void (await f.admin.query(`drop trigger if exists ${name} on audit_events`));
}
/** 会社の役（tenant_memberships）を入れる */
const joinTenant = (p: Person, role: string) =>
  f.admin.query("insert into tenant_memberships (tenant_id, member_id, role, status) values ($1, $2, $3, 'active')", [
    p.tenantId,
    p.id,
    role,
  ]);
/** g1 の席のメンバーを新しく 1 人（試験どうしで件数を混ぜないため） */
export const freshMember = async (name: string, scope = W.g1): Promise<Person> => {
  const p = await f.person(W.tenantId, scope, { name });
  await joinTenant(p, "member");
  return p;
};
/** 新しい台帳（g1・段階 5 つ）。件数・番号を数える試験が自分だけの台帳を持つ */
export const freshLedger = (name: string, stages = true): Promise<Ledger> =>
  seedLedger(W.tenantId, W.g1, `${name} ${Math.random().toString(36).slice(2, 7)}`, stages);

/** 土台を立てる（各ファイルの頭で 1 回）。会社 A（グループ 2 つ・人 8 人・台帳 2 つ）と会社 B（人 1 人・台帳 1 つ） */
export function setupLedgerRecords(): void {
  beforeAll(async () => {
    f = await makeFixture([]);
    const A = await f.company("K2019 の会社 A", "LA");
    const B = await f.company("K2019 の会社 B", "LB");
    const scope = async (name: string, prefix: string) =>
      (
        await one<{ id: string }>(
          "insert into scopes (tenant_id, parent_id, name, ticket_prefix) values ($1, $2, $3, $4) returning id",
          [A.tenantId, A.rootScope, name, prefix],
        )
      ).id;
    const g1 = await scope("営業", "EG");
    const g2 = await scope("経理", "KR");
    const person = async (name: string, s: string, role: string): Promise<Person> => {
      const p = await f.person(A.tenantId, s, { name });
      await joinTenant(p, role);
      return p;
    };
    const admin = await person("高本 聖斗", A.rootScope, "admin");
    const manager = await person("佐藤 花子", g1, "member");
    const editor = await person("鈴木 一郎", g1, "member");
    const mate = await person("田中 美咲", g1, "member");
    const mate2 = await person("山田 次郎", g1, "member");
    const other = await person("経理の人", g2, "member");
    const viewer = await person("閲覧のみの人", g1, "viewer");
    const guest = await person("依頼する人", g1, "requester");
    await f.admin.query(
      "insert into scope_memberships (tenant_id, scope_id, member_id, role) values ($1, $2, $3, 'manager')",
      [A.tenantId, g1, manager.id],
    );
    await f.admin.query(
      `insert into permissions (tenant_id, grantee_member_id, target_kind_id, scope_id, ability_id)
       values ($1, $2, 'ledger_records', $3, 'edit')`,
      [A.tenantId, editor.id, g1],
    );
    const outsider = await f.person(B.tenantId, B.rootScope, { name: "別の会社の人" });
    await joinTenant(outsider, "admin");
    W = {
      tenantId: A.tenantId,
      root: A.rootScope,
      g1,
      g2,
      admin,
      manager,
      editor,
      mate,
      mate2,
      other,
      viewer,
      guest,
      deals: await seedLedger(A.tenantId, g1, "案件"),
      bills: await seedLedger(A.tenantId, g2, "請求"),
      tenantB: B.tenantId,
      outsider,
      dealsB: await seedLedger(B.tenantId, B.rootScope, "別の会社の案件"),
    };
    for (const op of OPS) f.limits[op] = 100_000;
    leafHooks(f, ["ledger-records"]);
  });
  afterAll(async () => {
    await f?.close();
  });
}
