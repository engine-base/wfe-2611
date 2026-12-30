// K-2067「チケットを CSV で取り込む」の口の試験（createTicketImport・getTicketImport・commitTicketImport・本物の DB）。行 ID（K2067-API-…）は 11_tickets/K-2067.md の表と 1 対 1。
//   下見：行を本当に作ってみて全部戻す（番号・知らせ・記録も残らない）。確定：同じ行を 1 つの取引で作る。答えの形は 3 つの口で同じ。
//   CSV を行と列に分けるのと、列を合わせるのは画面（apps/web/test/k2067-ticket-csv.test.ts）。ここは分けた後の字の並びを送る。
import { randomUUID } from "node:crypto";
import { beforeAll, describe, expect, it } from "vitest";
import { sweepAttachments } from "../../../src/features/F4/attachments/sweep.js";
import { msg, setupHandover, type P, type World } from "../F8/handover.harness.js";

const h = setupHandover("K2067");
const OPS = ["createTicketImport", "getTicketImport", "commitTicketImport"] as const;

interface Line {
  line: number;
  title: string;
  ok: boolean;
  reason: string | null;
  notes: string[];
  kind: string | null;
  assignee: string | null;
  due_on: string | null;
  stage: string | null;
  priority: string | null;
  id: string | null;
  number: string | null;
}
interface Result {
  id: string;
  scope_id: string;
  file_name: string;
  state: string;
  total: number;
  ok_count: number;
  error_count: number;
  rows: Line[];
}
type Cells = Record<string, string>;

beforeAll(async () => {
  await h.use(["ticket-import"]);
  for (const op of OPS) h.limits[op] = 10_000;
}, 120_000);

const auth = (who: P, key?: string) => ({ ...who.auth, ...(key ? { "idempotency-key": key } : {}) });
/** 行（1 行目は列の名前なので 2 から）。書かなければ種別・担当者・期限の在る、通る行 */
const lines = (rows: readonly Cells[]) =>
  rows.map((r, i) => ({ line: i + 2, kind: "タスク", assignee: "高本 聖斗", due_on: h.jstDay(7), ...r }));
const bodyOf = (w: World, rows: readonly Cells[], o: Record<string, unknown> = {}) => ({
  scope_id: w.co.eg,
  file_name: "tickets.csv",
  source: "generic",
  on_unknown: "skip",
  rows: lines(rows),
  ...o,
});
const post = (who: P, body: unknown, key?: string) =>
  h.req("POST", "/ticket_imports", { headers: auth(who, key), body });
const read = (who: P, id: string) => h.req("GET", `/ticket_imports/${id}`, { headers: who.auth });
const commit = (who: P, id: string, key: string = randomUUID()) =>
  h.req("POST", `/ticket_imports/${id}/commit`, { headers: auth(who, key) });
const dataOf = async (r: Response, status: number): Promise<Result> => {
  expect(r.status, await r.clone().text()).toBe(status);
  return ((await r.json()) as { data: Result }).data;
};
const check = async (w: World, rows: readonly Cells[], o: Record<string, unknown> = {}, who = w.boss) =>
  dataOf(await post(who, bodyOf(w, rows, o)), 201);
const put = async (w: World, id: string, who = w.boss) => dataOf(await commit(who, id), 200);
const ticketCount = (w: World) => h.num("select count(*) as n from tickets where tenant_id = $1", [w.co.tenantId]);
const noteCount = (w: World) => h.num("select count(*) as n from notifications where tenant_id = $1", [w.co.tenantId]);
const nextNo = (w: World) => h.num("select next_ticket_no as n from scopes where id = $1", [w.co.eg]);
const importRow = (id: string) =>
  h.one<{ state: string; lines: unknown[]; rows: number }>(
    "select state, lines, rows from ticket_imports where id = $1",
    [id],
  );
const reasons = (d: Result) => d.rows.map((r) => r.reason);
const invalidField = async (r: Response) => {
  expect(r.status, await r.clone().text()).toBe(422);
  return ((await r.json()) as { details: { field: string; message: string }[] }).details[0]!;
};

describe("K-2067 CSV の下見と確定", () => {
  it("K2067-API-001 下見：入る行と入らない行を分けて 201 で返し、残すのは下見の 1 行だけ。チケット・番号・知らせ・証跡は増えない。読む口も同じ答え", async () => {
    const w = await h.world();
    const [no, notes] = [await nextNo(w), await noteCount(w)];
    const d = await check(w, [{ title: "一次返信", assignee: "佐藤 花子" }, { title: "" }]);
    expect(Object.keys(d).sort()).toEqual(
      ["error_count", "file_name", "id", "ok_count", "rows", "scope_id", "state", "total"].sort(),
    );
    expect(d).toMatchObject({
      scope_id: w.co.eg,
      file_name: "tickets.csv",
      state: "checking",
      total: 2,
      ok_count: 1,
      error_count: 1,
    });
    expect(d.rows[0]).toEqual({
      line: 2,
      title: "一次返信",
      ok: true,
      reason: null,
      notes: [],
      kind: "タスク",
      assignee: "佐藤 花子",
      due_on: h.jstDay(7),
      stage: null,
      priority: "中",
      id: null,
      number: null,
    });
    expect(d.rows[1]).toMatchObject({ line: 3, ok: false, reason: "題名がありません" });
    expect([await ticketCount(w), await nextNo(w), await noteCount(w)]).toEqual([0, no, notes]);
    expect(await h.audits(d.id, "ticket.import")).toBe(0);
    expect(await dataOf(await read(w.boss, d.id), 200)).toEqual(d);
  });

  it("K2067-API-002 確定：入る行だけが、合わせた値（種別・担当者・期限・開始日・状態・優先度と理由・予定時間・マイルストーン・本文）で作られ、番号が続きで付く。証跡は 1 行で、題名を書かない", async () => {
    const w = await h.world();
    await h.f.admin.query(
      "insert into ticket_milestones (tenant_id, name, due_on, position) values ($1, '年度末', '2027-03-31', 10)",
      [w.co.tenantId],
    );
    const no = await nextNo(w);
    const d = await check(w, [
      {
        title: "見積の送付（社外秘）",
        assignee: "佐藤花子",
        start_on: h.jstDay(1).replaceAll("-", "/"),
        due_on: h.jstDay(9).replaceAll("-", "/"),
        stage: "作業中",
        priority: "高",
        priority_reason: "先方の締めが近い",
        estimate_hours: "1.5",
        milestone: "年度末",
        body: "先方へ送る\n控えを残す",
      },
      { title: "" },
      { title: "請求の確認" },
    ]);
    const done = await put(w, d.id);
    expect(done).toMatchObject({ id: d.id, state: "committed", total: 3, ok_count: 2, error_count: 1 });
    expect(done.rows.map((r) => r.number)).toEqual([`EG-${no}`, null, `EG-${no + 1}`]);
    const t = await h.one<Record<string, unknown>>(
      `select t.title, t.assignee_member_id, to_char(t.start_on, 'YYYY-MM-DD') as start_on, to_char(t.due_on, 'YYYY-MM-DD') as due_on,
              s.key as stage, t.priority, t.priority_reason, t.estimate_minutes, m.name as milestone, b.body->>'text' as text, t.created_by, t.scope_id
         from tickets t join ticket_stages s on s.id = t.stage_id
         left join ticket_milestones m on m.id = t.milestone_id
         join ticket_sections b on b.ticket_id = t.id
        where t.id = $1`,
      [done.rows[0]!.id],
    );
    expect(t).toMatchObject({
      title: "見積の送付（社外秘）",
      assignee_member_id: w.sato.id,
      start_on: h.jstDay(1),
      due_on: h.jstDay(9),
      stage: "doing",
      priority: "high",
      priority_reason: "先方の締めが近い",
      estimate_minutes: 90,
      milestone: "年度末",
      created_by: w.boss.id,
      scope_id: w.co.eg,
    });
    expect(String(t["text"])).toContain("控えを残す");
    expect(await ticketCount(w)).toBe(2);
    expect(await h.audits(d.id, "ticket.import")).toBe(1);
    const audit = await h.one<{ payload: unknown }>(
      "select payload from audit_events where action = 'ticket.import' and target_id = $1",
      [d.id],
    );
    expect(audit.payload).toMatchObject({ scope_id: w.co.eg, created: 2, failed: 1 });
    expect(JSON.stringify(audit.payload)).not.toContain("社外秘");
    expect(await dataOf(await read(w.boss, d.id), 200)).toEqual(done);
    expect((await importRow(d.id)).lines).toEqual([]);
  });

  it("K2067-API-003 使えない値の行は入れない（skip）：在らない担当者・種別・状態・優先度・マイルストーン・止まっている人・同じ名前の人が 2 人・完了・読めない日付・過ぎた期限・期限より後の開始日・読めない時間が、それぞれの訳で外れる", async () => {
    const w = await h.world();
    await h.f.person(w.co.tenantId, w.co.eg, { name: "鈴木 一郎" });
    const d = await check(w, [
      { title: "a", assignee: "山田 太郎" },
      { title: "b", kind: "雑務" },
      { title: "c", stage: "検討中" },
      { title: "d", priority: "最高" },
      { title: "e", milestone: "来期" },
      { title: "f", assignee: "田中 美咲" },
      { title: "g", assignee: "鈴木 一郎" },
      { title: "h", stage: "完了" },
      { title: "i", due_on: "来週" },
      { title: "j", due_on: "2020/1/5" },
      { title: "k", start_on: h.jstDay(8) },
      { title: "l", estimate_hours: "半日" },
      { title: "m", assignee: "" },
      { title: "n", due_on: "" },
      { title: "o", priority: "高" },
    ]);
    expect(reasons(d)).toEqual([
      "担当者「山田 太郎」が見つかりません",
      "種別「雑務」が見つかりません",
      "状態「検討中」が見つかりません",
      "優先度「最高」が見つかりません",
      "マイルストーン「来期」が見つかりません",
      "担当者「田中 美咲」が見つかりません",
      "担当者「鈴木 一郎」が 2 つあり、どれか決められません",
      "状態「完了」のチケットは、取り込みでは作れません",
      "期限「来週」を日付として読めません",
      "期限（2020-01-05）が今日より前です",
      `開始日（${h.jstDay(8)}）が期限より後です`,
      "予定時間「半日」を時間の数として読めません",
      "担当者がありません",
      "期限がありません",
      "優先度「高」には理由が要りますが、書いてありません",
    ]);
    expect(d.ok_count).toBe(0);
  });

  it("K2067-API-004 使えない値は決めた値で入れる（default）：空と使えない値が、決めた種別・担当者・期限などに替わり、替えた値は notes に残る（空を埋めた分は残さない）。完了の行と題名の無い行は、それでも入らない", async () => {
    const w = await h.world();
    const kind = await h.one<{ id: string }>(
      "select id from ticket_kinds where tenant_id = $1 and name = 'タスク' and deleted_at is null",
      [w.co.tenantId],
    );
    const day = h.jstDay(30);
    const o = {
      on_unknown: "default",
      defaults: { kind_id: kind.id, assignee_member_id: w.suzuki.id, due_on: day },
    };
    const d = await check(
      w,
      [
        { title: "全部が空", kind: "", assignee: "", due_on: "" },
        {
          title: "全部が使えない",
          kind: "雑務",
          assignee: "山田 太郎",
          due_on: "2020/1/5",
          start_on: "いつか",
          stage: "検討中",
          priority: "高",
          estimate_hours: "半日",
          milestone: "来期",
        },
        { title: "終わった物", stage: "完了" },
        { title: " " },
      ],
      o,
    );
    expect(d.rows[0]).toMatchObject({ ok: true, notes: [], kind: "タスク", assignee: "鈴木 一郎", due_on: day });
    expect(d.rows[1]).toMatchObject({ ok: true, kind: "タスク", assignee: "鈴木 一郎", due_on: day, priority: "中" });
    expect(d.rows[1]!.notes).toEqual([
      "種別「雑務」が見つかりません（「タスク」で入れます）",
      "担当者「山田 太郎」が見つかりません（「鈴木 一郎」で入れます）",
      `期限（2020-01-05）が今日より前です（${day} で入れます）`,
      "開始日「いつか」を日付として読めません（開始日は今日で入れます）",
      "状態「検討中」が見つかりません（初めの状態で入れます）",
      "優先度「高」には理由が要りますが、書いてありません（「中」で入れます）",
      "予定時間「半日」を時間の数として読めません（空で入れます）",
      "マイルストーン「来期」が見つかりません（空で入れます）",
    ]);
    expect(reasons(d).slice(2)).toEqual(["状態「完了」のチケットは、取り込みでは作れません", "題名がありません"]);
    expect((await put(w, d.id)).ok_count).toBe(2);
  });

  it("K2067-API-005 作る口の決まりがそのまま効く：201 字の題名・必ず入れる追加項目のある種別・4 段目の親子は、その行だけが訳つきで外れ、ほかの行は入る", async () => {
    const w = await h.world();
    const must = await h.one<{ id: string }>(
      "insert into ticket_kinds (tenant_id, name, position) values ($1, '申請', 90) returning id",
      [w.co.tenantId],
    );
    const field = await h.one<{ id: string }>(
      "insert into custom_fields (tenant_id, name, field_type, required, options) values ($1, '申請の番号', 'short_text', true, '[]') returning id",
      [w.co.tenantId],
    );
    await h.f.admin.query("insert into custom_field_kinds (tenant_id, field_id, kind_id) values ($1, $2, $3)", [
      w.co.tenantId,
      field.id,
      must.id,
    ]);
    const d = await check(w, [
      { title: "あ".repeat(201) },
      { title: "備品の申請", kind: "申請" },
      { title: "1 段目", key: "A" },
      { title: "2 段目", key: "B", parent_key: "A" },
      { title: "3 段目", key: "C", parent_key: "B" },
      { title: "4 段目", parent_key: "C" },
    ]);
    expect(reasons(d)).toEqual([
      "題名は 200 文字までです",
      "この種別には、必ず入れる追加項目があります。CSV では入れられないので、1 件ずつ作るか、ほかの種別にしてください",
      null,
      null,
      null,
      msg("E-VAL-015"),
    ]);
    expect((await put(w, d.id)).ok_count).toBe(3);
  });

  it("K2067-API-006 親子：子が先に書いてあっても親につながる。ファイルに無い親は今ある番号で引く。見つからない親・入らない親・輪・重なるキーは訳つきで外れ、default なら親なしで入る", async () => {
    const w = await h.world();
    const now = await h.ticket(w);
    const rows: Cells[] = [
      { title: "子", key: "P-2", parent_key: "P-1" },
      { title: "親", key: "P-1" },
      { title: "今ある物の子", parent_key: now.number.toLowerCase() },
      { title: "親が無い", parent_key: "ZZ-999" },
      { title: "", key: "P-3" },
      { title: "親が入らない", parent_key: "P-3" },
      { title: "キーが重なる", key: "p-1" },
      { title: "自分が親", key: "P-4", parent_key: "P-4" },
    ];
    const d = await check(w, rows);
    expect(reasons(d)).toEqual([
      null,
      null,
      null,
      "親「ZZ-999」が見つかりません",
      "題名がありません",
      "親の行（6 行目）が入りません",
      "キー「p-1」が 3 行目と重なっています",
      "親をたどると自分に戻ります",
    ]);
    const done = await put(w, d.id);
    const parentOf = async (i: number) =>
      (await h.one<{ p: string | null }>("select parent_ticket_id as p from tickets where id = $1", [done.rows[i]!.id]))
        .p;
    expect([await parentOf(0), await parentOf(1), await parentOf(2)]).toEqual([done.rows[1]!.id, null, now.id]);
    const loose = await check(w, rows, { on_unknown: "default" });
    expect(loose.rows.map((r) => r.ok)).toEqual([true, true, true, true, false, true, false, true]);
    expect(loose.rows[3]!.notes).toEqual(["親「ZZ-999」が見つかりません（親なしで入れます）"]);
  });

  it("K2067-API-007 重ね押し：確定を同時に 2 本・後からもう 1 本送っても、作るのは 1 回だけで、どれも同じ答え。下見は同じ冪等の鍵なら 1 つだけ残る", async () => {
    const w = await h.world();
    const d = await check(w, [{ title: "一次返信", assignee: "佐藤 花子" }, { title: "見積" }]);
    const both = await Promise.all([commit(w.boss, d.id), commit(w.boss, d.id)]);
    const [a, b] = [await dataOf(both[0], 200), await dataOf(both[1], 200)];
    expect(b).toEqual(a);
    expect(await put(w, d.id)).toEqual(a);
    expect(await ticketCount(w)).toBe(2);
    expect(await h.notes(w.sato.id, "ticket.imported")).toHaveLength(1);
    expect(await h.audits(d.id, "ticket.import")).toBe(1);
    const key = randomUUID();
    const body = bodyOf(w, [{ title: "もう 1 つ" }]);
    const first = await dataOf(await post(w.boss, body, key), 201);
    expect(await dataOf(await post(w.boss, body, key), 201)).toEqual(first);
    expect(await h.num("select count(*) as n from ticket_imports where uploaded_by = $1", [w.boss.id])).toBe(2);
  });

  it("K2067-API-008 途中で落ちる：最後の書き込みで落ちても、作る途中で落ちても 503・E-PAGE-003 で 1 件も残らず、押し直せば入る。下見も同じ。ログに題名・担当者・ファイルの名前を出さない", async () => {
    const w = await h.world();
    const d = await check(w, [{ title: "社外秘の題名", assignee: "佐藤 花子" }, { title: "見積" }]);
    const [no, notes] = [await nextNo(w), await noteCount(w)];
    const down = async (r: Response) => {
      expect(r.status).toBe(503);
      expect(((await r.json()) as { code: string }).code).toBe("E-PAGE-003");
    };
    const logs = await h.captureLogs(async () => {
      await h.breakOn("ticket_imports", w.co.tenantId, "update", async () => down(await commit(w.boss, d.id)));
      await h.breakOn("ticket_sections", w.co.tenantId, "insert", async () => {
        await down(await commit(w.boss, d.id));
        await down(await post(w.boss, bodyOf(w, [{ title: "社外秘の題名" }])));
      });
    });
    for (const word of ["社外秘", "佐藤", "tickets.csv"]) expect(logs).not.toContain(word);
    expect([await ticketCount(w), await nextNo(w), await noteCount(w)]).toEqual([0, no, notes]);
    expect((await importRow(d.id)).state).toBe("checking");
    expect((await put(w, d.id)).ok_count).toBe(2);
  });

  it("K2067-API-009 知らせ：担当者ごとに 1 行だけ（何件でも）。1 件ずつの知らせは残らず、取り込んだ本人には届かない。前からの知らせは消えない。鈴には行き先 /tickets で出る", async () => {
    const w = await h.world();
    const old = await h.ticket(w, { assignee: w.sato });
    await h.f.admin.query(
      "insert into notifications (tenant_id, member_id, channel_id, event_kind_id, payload, dedupe_key, created_by) values ($1, $2, 'inapp', 'ticket.assigned', $3, $4, $5)",
      [
        w.co.tenantId,
        w.sato.id,
        JSON.stringify({ ticket_id: old.id, number: old.number }),
        `ticket_assigned:${old.id}:${w.sato.id}`,
        w.boss.id,
      ],
    );
    const d = await check(w, [
      { title: "1", assignee: "佐藤 花子" },
      { title: "2", assignee: "佐藤 花子" },
      { title: "3", assignee: "佐藤 花子" },
      { title: "4", assignee: "鈴木 一郎" },
      { title: "5" },
    ]);
    await put(w, d.id);
    const sato = await h.notes(w.sato.id, "ticket.imported");
    expect(sato).toHaveLength(1);
    expect(sato[0]!["payload"]).toEqual({ from_member_id: w.boss.id, from_name: "高本 聖斗", count: 3 });
    expect(await h.notes(w.suzuki.id, "ticket.imported")).toHaveLength(1);
    expect(await h.notes(w.boss.id, "ticket.imported")).toHaveLength(0);
    expect(await h.notes(w.sato.id, "ticket.assigned")).toHaveLength(1);
    expect(await h.notes(w.suzuki.id, "ticket.assigned")).toHaveLength(0);
    const { KINDS, hrefOf } = await import("../../../src/features/F7/notifications/kinds.js");
    expect(KINDS["ticket.imported"]).toMatchObject({ tag: "write", ticket: false });
    expect(hrefOf("ticket.imported", {})).toBe("/tickets");
  });

  it("K2067-API-010 書けない人：閲覧のみの人・ほかのグループの人・よその会社の人・無いグループは 403 で何も残らない。下見の後に書けなくなった人の確定も 403", async () => {
    const w = await h.world();
    const rows = [{ title: "一次返信" }];
    for (const who of [w.viewer, w.jdMember, w.outsider])
      expect((await post(who, bodyOf(w, rows))).status, who.name).toBe(403);
    expect((await post(w.boss, bodyOf(w, rows, { scope_id: randomUUID() }))).status).toBe(403);
    expect(await h.num("select count(*) as n from ticket_imports where scope_id = $1", [w.co.eg])).toBe(0);
    const d = await check(w, rows, {}, w.sato);
    await h.f.admin.query("delete from permissions where grantee_member_id = $1", [w.sato.id]);
    expect((await commit(w.sato, d.id)).status).toBe(403);
    expect(await ticketCount(w)).toBe(0);
  });

  it("K2067-API-011 本人だけ：ほかの人・グループのマネージャー・よその会社の人には、読むも確定も 404（在る事を明かさない）。取り込みの記録を見られる人も、確定は 403", async () => {
    const w = await h.world();
    const d = await check(w, [{ title: "一次返信" }]);
    for (const who of [w.sato, w.mgr, w.outsider]) {
      expect((await read(who, d.id)).status, who.name).toBe(404);
      expect((await commit(who, d.id)).status, who.name).toBe(404);
    }
    expect((await read(w.boss, randomUUID())).status).toBe(404);
    await h.f.admin.query(
      "insert into permissions (tenant_id, grantee_member_id, target_kind_id, scope_id, ability_id) values ($1, $2, 'ticket_imports', null, 'view')",
      [w.co.tenantId, w.mgr.id],
    );
    expect((await read(w.mgr, d.id)).status).toBe(403);
    expect((await commit(w.mgr, d.id)).status).toBe(403);
    expect(await ticketCount(w)).toBe(0);
  });

  it("K2067-API-012 入口：形の誤りは 422 と欄・ログインが無ければ 401・1 分の上限を超えれば 429。どれも下見もチケットも残らない", async () => {
    const w = await h.world();
    const ok = bodyOf(w, [{ title: "a" }]);
    const row = ok.rows[0]!;
    const bad: [string, unknown][] = [
      ["rows", { ...ok, rows: [] }],
      ["source", { ...ok, source: "excel" }],
      ["on_unknown", { ...ok, on_unknown: "ask" }],
      ["file_name", { ...ok, file_name: "" }],
      ["rows.0", { ...ok, rows: ["一次返信"] }],
      ["rows.0.line", { ...ok, rows: [{ ...row, line: 0 }] }],
      ["rows.0.memo", { ...ok, rows: [{ ...row, memo: "x" }] }],
      ["rows.0.due_on", { ...ok, rows: [{ ...row, due_on: 20260105 }] }],
      ["rows.0.kind", { ...ok, rows: [{ ...row, kind: "あ".repeat(2001) }] }],
      ["defaults.owner", { ...ok, defaults: { owner: w.boss.id } }],
      ["defaults.kind_id", { ...ok, defaults: { kind_id: randomUUID() } }],
      ["defaults.assignee_member_id", { ...ok, defaults: { assignee_member_id: w.stopped.id } }],
      ["defaults.due_on", { ...ok, defaults: { due_on: h.jstDay(-1) } }],
      ["mapping", { ...ok, mapping: { 件名: "x".repeat(17_000) } }],
    ];
    for (const [field, body] of bad) expect((await invalidField(await post(w.boss, body))).field, field).toBe(field);
    expect((await read(w.boss, "not-a-uuid")).status).toBe(422);
    expect((await commit(w.boss, "not-a-uuid")).status).toBe(422);
    const id = randomUUID();
    const calls: [string, string, string][] = [
      ["createTicketImport", "POST", "/ticket_imports"],
      ["getTicketImport", "GET", `/ticket_imports/${id}`],
      ["commitTicketImport", "POST", `/ticket_imports/${id}/commit`],
    ];
    for (const [op, method, path] of calls) {
      const body = op === "createTicketImport" ? { body: ok } : {};
      expect((await h.req(method, path, body)).status, op).toBe(401);
      const before = h.limits[op]!;
      h.limits[op] = 0;
      try {
        expect((await h.req(method, path, { headers: w.boss.auth, ...body })).status, op).toBe(429);
      } finally {
        h.limits[op] = before;
      }
    }
    expect(await h.num("select count(*) as n from ticket_imports where tenant_id = $1", [w.co.tenantId])).toBe(0);
  });

  it("K2067-API-013 行の数の上限は表の値：会社の行で 2 にすると、3 行は 422（上限と今の行の数が文に出る）・2 行は通る。ほかの会社は既定の値のまま", async () => {
    const w = await h.world();
    const rows = [{ title: "1" }, { title: "2" }, { title: "3" }];
    await h.f.admin.query("insert into ledger_limits (tenant_id, key, value) values ($1, 'ticket_import_max', 2)", [
      w.co.tenantId,
    ]);
    expect(await invalidField(await post(w.boss, bodyOf(w, rows)))).toEqual({
      field: "rows",
      message: "一度に取り込めるのは 2 件までです（このファイルは 3 件）。ファイルを分けてください",
    });
    expect((await check(w, rows.slice(0, 2))).ok_count).toBe(2);
    expect((await check(await h.world(), rows)).ok_count).toBe(3);
  });

  it("K2067-API-014 新しい下見をすると、前の自分の下見はやめた物になり行の中身が消える。前の下見の確定は 409・E-IMP-001 で 1 件も作らない。ほかの人の下見はそのまま", async () => {
    const w = await h.world();
    const old = await check(w, [{ title: "前の物" }]);
    const others = await check(w, [{ title: "佐藤の物" }], {}, w.sato);
    const fresh = await check(w, [{ title: "新しい物" }]);
    expect(await importRow(old.id)).toEqual({ state: "cancelled", lines: [], rows: 1 });
    const r = await commit(w.boss, old.id);
    expect(r.status).toBe(409);
    expect(await r.json()).toMatchObject({ code: "E-IMP-001", message: msg("E-IMP-001") });
    expect(await ticketCount(w)).toBe(0);
    expect((await put(w, fresh.id)).ok_count).toBe(1);
    expect((await put(w, others.id, w.sato)).ok_count).toBe(1);
  });

  it("K2067-API-015 下見の後にマスタが変わる：確定はその時のマスタで見直し、使えなくなった行だけが訳つきで外れて、残りは入る", async () => {
    const w = await h.world();
    await h.f.admin.query("insert into ticket_kinds (tenant_id, name, position) values ($1, '調査', 90)", [
      w.co.tenantId,
    ]);
    const d = await check(w, [{ title: "調べ物", kind: "調査" }, { title: "一次返信" }]);
    expect(d.ok_count).toBe(2);
    await h.f.admin.query("update ticket_kinds set deleted_at = now() where tenant_id = $1 and name = '調査'", [
      w.co.tenantId,
    ]);
    const done = await put(w, d.id);
    expect([done.ok_count, done.error_count]).toEqual([1, 1]);
    expect(reasons(done)).toEqual(["種別「調査」が見つかりません", null]);
  });

  it("K2067-API-016 Backlog の書き出し：初めからある状態の名前（未対応・処理中・完了）を会社の段に読み替える。完了は入らない。ほかの CSV では読み替えない", async () => {
    const w = await h.world();
    const rows = [
      { title: "1", stage: "未対応" },
      { title: "2", stage: "処理中" },
      { title: "3", stage: "完了" },
      { title: "4", stage: "処理済み" },
    ];
    const d = await check(w, rows, { source: "backlog" });
    expect(d.rows.map((r) => r.stage)).toEqual(["未着手", "作業中", null, null]);
    expect(reasons(d).slice(2)).toEqual([
      "状態「完了」のチケットは、取り込みでは作れません",
      "状態「処理済み」が見つかりません",
    ]);
    expect((await check(w, rows)).ok_count).toBe(0);
  });

  const EMPTY = { state: "cancelled", lines: [], results: [], errors: [], mapping: {}, options: {}, file_name: null };
  const kept = (id: string) =>
    h.one<Record<string, unknown>>(
      "select state, lines, results, errors, mapping, options, file_name from ticket_imports where id = $1",
      [id],
    );
  const age = (id: string, days: number) =>
    h.f.admin.query("update ticket_imports set created_at = now() - make_interval(days => $2) where id = $1", [
      id,
      days,
    ]);

  it("K2067-API-017 やめた下見に中身が残らない：新しい下見をすると、前の下見の行・結果・入らない訳・列の合わせ方・決めた値・ファイルの名前が全部空になる。前の下見を読むと 0 行で、新しい下見は読めて確定できる", async () => {
    const w = await h.world();
    const o = { mapping: { 件名: "title" }, file_name: "秘密の会社.csv" };
    const old = await check(w, [{ title: "秘密の題名" }, { title: "入らない題名", assignee: "いない人" }], o);
    expect([old.ok_count, old.error_count]).toEqual([1, 1]);
    const fresh = await check(w, [{ title: "新しい物" }, { title: "入らない物", assignee: "いない人" }], o);
    expect(await kept(old.id)).toEqual(EMPTY);
    expect(await dataOf(await read(w.boss, old.id), 200)).toMatchObject({ state: "cancelled", total: 0, rows: [] });
    expect(await dataOf(await read(w.boss, fresh.id), 200)).toEqual(fresh);
    const done = await put(w, fresh.id);
    expect([done.ok_count, done.error_count]).toEqual([1, 1]);
    expect(await dataOf(await read(w.boss, fresh.id), 200)).toEqual(done);
  });

  it("K2067-API-018 放った下見の片付け：表の日数（会社の行で 2）を過ぎた確かめ中だけが、ファイルの片付けの時と誰かが新しい下見をした時に空になる。日数の内の下見・確定した物・ほかの会社の下見は残る。空にした下見の確定は 409 E-IMP-001", async () => {
    const w = await h.world();
    const other = await h.world();
    await h.f.admin.query(
      "insert into ledger_limits (tenant_id, key, value) values ($1, 'ticket_import_keep_days', 2)",
      [w.co.tenantId],
    );
    const done = await check(w, [{ title: "確定した物" }]);
    const result = await put(w, done.id);
    const old = await check(w, [{ title: "放った物" }]);
    const young = await check(w, [{ title: "まだ新しい物" }], {}, w.sato);
    const theirs = await check(other, [{ title: "よその物" }]);
    for (const [id, days] of [
      [done.id, 3],
      [old.id, 3],
      [young.id, 1],
      [theirs.id, 3],
    ] as const)
      await age(id, days);
    const objects = { delete: () => Promise.reject(new Error("置き場には触らない")) };
    await sweepAttachments(
      { appPool: h.f.pool, objects },
      { tenantId: w.co.tenantId, userId: w.boss.id, role: "member" },
    );
    expect(await kept(old.id)).toEqual(EMPTY);
    const r = await commit(w.boss, old.id);
    expect([r.status, ((await r.json()) as { code: string }).code]).toEqual([409, "E-IMP-001"]);
    expect(await dataOf(await read(w.boss, done.id), 200)).toEqual(result);
    expect(await dataOf(await read(w.sato, young.id), 200)).toEqual(young);
    expect(await dataOf(await read(other.boss, theirs.id), 200)).toEqual(theirs);
    await age(young.id, 3);
    await check(w, [{ title: "新しい物" }]);
    expect(await kept(young.id)).toEqual(EMPTY);
  });
});
