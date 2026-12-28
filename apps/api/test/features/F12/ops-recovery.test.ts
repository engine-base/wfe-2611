// K-2045「運営が、2 段階認証で入れなくなった人を確かめて外す」口 7 本（sendOpsRecoveryCode・checkOpsRecoveryCode・saveOpsRecoveryContact・
//   resetOpsTwoFactor・refuseOpsRecovery・getOpsRecoverySettings・updateOpsRecoverySettings）と getOpsInquiry の two_factor_help。
//   行 ID（K2045-API-021〜）は 11_tickets/K-2045.md の表と 1 対 1。土台は ops-act.harness.ts（偽の運営のログイン・本物の DB・本人確認の取り直しの時刻）。
//   頼みは本人の側の関数 app.two_factor_help_request で作る（口からの道は F1/recovery-help.test.ts が見る）。時刻は DB の行をずらして進める
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { randomUUID } from "node:crypto";
import { STEP, startOpsAct, type OpsAct } from "./ops-act.harness.js";
import { isFlat, OPS_TENANT, type Json, type Ws } from "./ops-ws.harness.js";
import type { Person } from "../fixture.js";

const OPS_EMAIL = "ops-k2045@example.com";
const WHY = "社内の電話番号で本人と話した";
interface Sent {
  to: string;
  subject: string;
  text: string;
}
const mails: Sent[] = [];
const failTo = new Set<string>();
let t: OpsAct;
let lead: Person; // 問い合わせ＋運営の人（外せる）
let staff: Person; // 問い合わせだけ

beforeAll(async () => {
  t = await startOpsAct("k2045", ["ops-recovery", "ops-inbox-read"], {
    mailer: async (m) => {
      if (failTo.has(m.to)) throw new Error("試験で落とした送り出し");
      mails.push({ to: m.to, subject: m.subject, text: m.text });
    },
    opsEmail: OPS_EMAIL,
  });
  // 1 分の回数の上限は K2045-API-041 だけが見る。ほかの行は同じ 2 人で続けて呼ぶので、当たらない数にしておく
  for (const op of ["sendOpsRecoveryCode", "checkOpsRecoveryCode"]) t.f.limits[op] = 1000;
  lead = await t.ops("佐野", ["inquiry", "ops_people"]);
  staff = await t.ops("受付", ["inquiry"]);
});
afterEach(async () => {
  vi.restoreAllMocks();
  failTo.clear();
  await t.f.admin.query("update app.two_factor_help_settings set code_required = true, contact_required = true");
});
afterAll(async () => {
  await t.close();
});

interface Case {
  w: Ws;
  p: Person;
  id: string;
  email: string;
  authId: string;
}
const authOf = async (p: Person) =>
  (await t.row<{ id: string; email: string }>(
    'select u.id, u.email from members m join kaname_auth."user" u on u.id = m.auth_user_id where m.id = $1',
    [p.id],
  ))!;
/** 2 段階認証を付けた人が、運営に問い合わせた形を作る */
const helped = async (label: string, pick?: (w: Ws) => Person): Promise<Case> => {
  const w = await t.ws(label);
  const p = pick ? pick(w) : await t.member(w, `本人 ${label}`);
  const u = await authOf(p);
  await t.f.admin.query('update kaname_auth."user" set "twoFactorEnabled" = true where id = $1', [u.id]);
  await t.f.admin.query("insert into sessions (tenant_id, member_id, kind_id) values ($1, $2, 'web')", [
    w.tenantId,
    p.id,
  ]);
  const v = (await t.row<{ v: Json & { error?: string } }>("select app.two_factor_help_request($1, null, 'JP') as v", [
    u.id,
  ]))!.v;
  expect(v.error).toBeUndefined();
  const id = (await t.row<{ id: string }>("select inquiry_id as id from app.two_factor_helps where auth_user_id = $1", [
    u.id,
  ]))!.id;
  return { w, p, id, email: u.email, authId: u.id };
};
const go = async (who: Person | null, method: string, path: string, body?: unknown, step?: number) => {
  const r = await t.act(who, method, path, body, step === undefined ? {} : { stepUpAgoSec: step });
  return { status: r.status, b: await t.json(r) };
};
const at = (id: string, tail: string) => `/ops/inquiries/${id}/recovery/${tail}`;
const send = (c: { id: string }, who: Person | null = staff) => go(who, "POST", at(c.id, "code"), {});
const check = (c: { id: string }, code: string, who: Person | null = staff) =>
  go(who, "POST", at(c.id, "code/check"), { code });
const contact = (c: { id: string }, contactId: string, who: Person | null = staff, note = WHY) =>
  go(who, "PUT", at(c.id, "contact"), { contact_id: contactId, method: "phone", note });
const reset = (
  c: { id: string },
  who: Person | null = lead,
  step: number | undefined = STEP,
  reason = "本人と確かめた",
) => go(who, "POST", at(c.id, "reset"), { reason }, step);
const refuse = (c: { id: string }, who: Person | null = staff) =>
  go(who, "POST", at(c.id, "refuse"), { reason: "会社の人が知らないと答えた" });
const codeIn = (to: string) => /番号：(\d{8})/.exec(mails.filter((m) => m.to === to).at(-1)!.text)![1]!;
const other = (code: string) => String((Number(code) + 1) % 100_000_000).padStart(8, "0");
/** 送り直しの 1 分の間を空けた形にする */
const passMinute = (c: Case) =>
  t.f.admin.query(
    "update app.two_factor_helps set code_sent_at = code_sent_at - interval '2 minutes' where inquiry_id = $1",
    [c.id],
  );
/** 2 つの確かめを両方済ませる */
const verified = async (c: Case) => {
  expect((await send(c)).status).toBe(201);
  expect((await check(c, codeIn(c.email))).status).toBe(200);
  expect((await contact(c, c.w.admin.id)).status).toBe(200);
};
/** 7 口を 1 回ずつ呼ぶ */
const all = (c: { id: string }, who: Person | null) => [
  () => send(c, who),
  () => check(c, "12345678", who),
  () => contact(c, randomUUID(), who),
  () => reset(c, who),
  () => refuse(c, who),
  () => go(who, "GET", "/ops/recovery_settings"),
  () => go(who, "PUT", "/ops/recovery_settings", { code_required: true, contact_required: true }),
];
const twoFactorOn = async (c: Case) =>
  (await t.row<{ on: boolean }>('select "twoFactorEnabled" as on from kaname_auth."user" where id = $1', [c.authId]))!
    .on;
const live = (c: Case) =>
  t.n("select count(*) as n from sessions where member_id = $1 and revoked_at is null", [c.p.id]);
const logs = async (c: Case, action: string) => ({
  ops: await t.n("select count(*) as n from ops_audit_events where target_tenant_id = $1 and action = $2", [
    c.w.tenantId,
    action,
  ]),
  ws: await t.n("select count(*) as n from audit_events where tenant_id = $1 and action = $2 and actor_role = 'ops'", [
    c.w.tenantId,
    action,
  ]),
});
const data = (x: { b: Json }) => x.b.data as Record<string, never> & Record<string, unknown>;
const quiet = () => vi.spyOn(console, "error").mockImplementation(() => undefined);

const KEYS = [
  "can_reset",
  "can_settings",
  "closed",
  "code",
  "contact",
  "mail_failed",
  "person",
  "ready",
  "requested_at",
  "state",
];

describe("K-2045 確かめる", () => {
  it("K2045-API-021 受信箱の 1 件：頼みなら two_factor_help に本人・2 つの確かめ・外せるかが入る（mail_failed の無い 9 欄）。連絡先の候補は本人でない会社の管理者だけ", async () => {
    const c = await helped("見る");
    const r = await go(staff, "GET", `/ops/inquiries/${c.id}`);
    expect(r.status, JSON.stringify(r.b)).toBe(200);
    const x = data(r)["two_factor_help"] as unknown as Record<string, Record<string, unknown>>;
    expect(Object.keys(x).sort()).toEqual(KEYS.filter((k) => k !== "mail_failed"));
    expect(x["person"]).toEqual({ name: "本人 見る", email: c.email, workspaces: [c.w.name] });
    expect(x["code"]).toMatchObject({ required: true, state: "none", tries_left: 5 });
    expect(x["contact"]!["candidates"]).toEqual([
      { id: c.w.admin.id, kind: "admin", name: "管理者 見る", email: (await authOf(c.w.admin)).email },
    ]);
    expect([x["state"], x["ready"], x["can_reset"], x["can_settings"]]).toEqual(["open", false, false, false]);
  });

  it("K2045-API-022 番号を送る：201・登録のメールにだけ 8 けたの番号が届く。答え・記録・DB の行に番号は出ない（DB はハッシュだけ）。担当なしなら自分が担当になる", async () => {
    const c = await helped("送る");
    const n0 = mails.length;
    const r = await send(c);
    expect(r.status, JSON.stringify(r.b)).toBe(201);
    expect(Object.keys(data(r)).sort()).toEqual(KEYS);
    expect(mails.slice(n0).map((m) => m.to)).toEqual([c.email]);
    const code = codeIn(c.email);
    expect(JSON.stringify(r.b)).not.toContain(code);
    expect(
      JSON.stringify(await t.row("select * from app.two_factor_helps where inquiry_id = $1", [c.id])),
    ).not.toContain(code);
    const rows = await t.f.admin.query("select payload from ops_audit_events where target_tenant_id = $1", [
      c.w.tenantId,
    ]);
    expect(JSON.stringify(rows.rows)).not.toContain(code);
    expect(await logs(c, "two_factor_help.code_send")).toEqual({ ops: 1, ws: 1 });
    expect(await t.row("select assignee_ops_member_id as a from inquiries where id = $1", [c.id])).toEqual({
      a: staff.id,
    });
  });

  it("K2045-API-023 番号を確かめる：合えば 200・state ok。違えば 422・E-OPS-029 で残りの回数が減る。どちらも記録に残る。合った後にもう一度送る・確かめるは 409・E-OPS-032", async () => {
    const c = await helped("合う");
    await send(c);
    const code = codeIn(c.email);
    const bad = await check(c, other(code));
    expect([bad.status, bad.b["code"]]).toEqual([422, "E-OPS-029"]);
    const seen = data(await go(staff, "GET", `/ops/inquiries/${c.id}`))["two_factor_help"] as unknown as {
      code: { tries_left: number };
    };
    expect(seen.code.tries_left).toBe(4);
    const ok = await check(c, code);
    expect(ok.status, JSON.stringify(ok.b)).toBe(200);
    expect(data(ok)["code"]).toMatchObject({ state: "ok" });
    expect(await logs(c, "two_factor_help.code_wrong")).toEqual({ ops: 1, ws: 1 });
    expect(await logs(c, "two_factor_help.code_ok")).toEqual({ ops: 1, ws: 1 });
    for (const x of [await send(c), await check(c, code)])
      expect([x.status, x.b["code"], isFlat(x.b)]).toEqual([409, "E-OPS-032", true]);
  });

  it("K2045-API-024 使えない番号：送っていない・5 回違えた後・24 時間を過ぎた・送った後に登録のメールが変わった → 正しい番号でも 409・E-OPS-030", async () => {
    const none = await helped("未送信");
    expect((await check(none, "12345678")).b["code"]).toBe("E-OPS-030");

    const locked = await helped("五回");
    await send(locked);
    const code = codeIn(locked.email);
    for (let i = 0; i < 5; i += 1) expect((await check(locked, other(code))).status).toBe(422);
    const r = await check(locked, code);
    expect([r.status, r.b["code"]]).toEqual([409, "E-OPS-030"]);

    const old = await helped("期限");
    await send(old);
    await t.f.admin.query(
      "update app.two_factor_helps set code_sent_at = now() - interval '24 hours 1 second' where inquiry_id = $1",
      [old.id],
    );
    expect((await check(old, codeIn(old.email))).b["code"]).toBe("E-OPS-030");

    const moved = await helped("メール替え");
    await send(moved);
    const sent = codeIn(moved.email);
    await t.f.admin.query('update kaname_auth."user" set email = $2 where id = $1', [
      moved.authId,
      `${t.run}-moved@example.test`,
    ]);
    expect((await check(moved, sent)).b["code"]).toBe("E-OPS-030");
  });

  it("K2045-API-025 送り直し：1 分の内は 429・待つ秒数。空ければ送れて前の番号は使えない。24 時間に 5 通まで", async () => {
    const c = await helped("送り直し");
    await send(c);
    const first = codeIn(c.email);
    const soon = await send(c);
    expect(soon.status).toBe(429);
    const sec = Number(soon.b["retry_after_sec"]);
    expect(sec >= 1 && sec <= 60).toBe(true);
    await passMinute(c);
    expect((await send(c)).status).toBe(201);
    if (codeIn(c.email) !== first) expect((await check(c, first)).status, "前の番号").toBe(422);
    for (let i = 3; i <= 5; i += 1) {
      await passMinute(c);
      expect((await send(c)).status, `${i} 通目`).toBe(201);
    }
    await passMinute(c);
    const sixth = await send(c);
    expect(sixth.status).toBe(429);
    expect(Number(sixth.b["retry_after_sec"])).toBeGreaterThan(60);
  });

  it("K2045-API-026 番号のメールを送れない：503・E-PAGE-003。送ったと記録せず、続けてすぐ送り直せる", async () => {
    const c = await helped("落ちる");
    failTo.add(c.email);
    const log = quiet();
    const r = await send(c);
    expect([r.status, r.b["code"]]).toEqual([503, "E-PAGE-003"]);
    expect(JSON.stringify(log.mock.calls)).not.toContain(c.email);
    expect(await logs(c, "two_factor_help.code_send")).toEqual({ ops: 0, ws: 0 });
    failTo.clear();
    expect((await send(c)).status).toBe(201);
  });

  it("K2045-API-027 会社への確かめ：登録済みの管理者を選んで記すと 200 で、確かめた人と事が残る。登録に無い相手は 409・E-OPS-032、空白だけの確かめた事は 422。二度目は 409", async () => {
    const c = await helped("会社");
    const ghost = await contact(c, randomUUID());
    expect([ghost.status, ghost.b["code"]]).toEqual([409, "E-OPS-032"]);
    expect((await contact(c, c.p.id)).status, "本人には確かめられない").toBe(409);
    expect((await contact(c, c.w.admin.id, staff, "　 ")).status).toBe(422);
    const ok = await contact(c, c.w.admin.id);
    expect(ok.status, JSON.stringify(ok.b)).toBe(200);
    expect((data(ok)["contact"] as unknown as Json)["done"]).toMatchObject({
      kind: "admin",
      name: "管理者 会社",
      method: "phone",
      note: WHY,
      by_name: "運営 受付",
    });
    expect(await logs(c, "two_factor_help.contact")).toEqual({ ops: 1, ws: 1 });
    expect((await contact(c, c.w.admin.id)).b["code"]).toBe("E-OPS-032");
  });

  it("K2045-API-028 本人が唯一の管理者：候補は請求先。請求先のメールが本人のメールと同じなら候補は無い", async () => {
    const c = await helped("一人", (w) => w.admin);
    const bill = (email: string) =>
      t.f.admin.query("update tenants set billing_contact = $2 where id = $1", [
        c.w.tenantId,
        { company: "一人の会社", attn: "経理 山本", email },
      ]);
    const list = async () =>
      (
        data(await go(staff, "GET", `/ops/inquiries/${c.id}`))["two_factor_help"] as unknown as {
          contact: { candidates: unknown[] };
        }
      ).contact.candidates;
    await bill(c.email.toUpperCase());
    expect(await list()).toEqual([]);
    await bill("keiri@example.test");
    expect(await list()).toEqual([
      { id: c.w.tenantId, kind: "billing", name: "経理 山本", email: "keiri@example.test" },
    ]);
    expect((await contact(c, c.w.tenantId)).status).toBe(200);
  });
});

describe("K-2045 外す・断る", () => {
  it("K2045-API-029 確かめがそろわない間は外せない：どちらも無い・番号だけ・会社だけは 409・E-OPS-031。2 段階認証もログインもそのまま", async () => {
    const c = await helped("そろわない");
    const no = async (why: string) => {
      const r = await reset(c);
      expect([r.status, r.b["code"]], why).toEqual([409, "E-OPS-031"]);
    };
    await no("どちらも無い");
    await send(c);
    await check(c, codeIn(c.email));
    await no("番号だけ");
    const d = await helped("会社だけ");
    await contact(d, d.w.admin.id);
    expect((await reset(d)).b["code"], "会社だけ").toBe("E-OPS-031");
    expect([await twoFactorOn(c), await live(c)]).toEqual([true, 1]);
    expect(await logs(c, "two_factor.reset")).toEqual({ ops: 0, ws: 0 });
  });

  it("K2045-API-030 外す：200。2 段階認証と全部のログインが切れ、問い合わせは済みになる。運営と会社の記録に、だれが・だれの分を・どう確かめたか・理由が残る。本人と会社の管理者にメールと受け箱の知らせが届く", async () => {
    const c = await helped("外す");
    await verified(c);
    const n0 = mails.length;
    const r = await reset(c);
    expect(r.status, JSON.stringify(r.b)).toBe(200);
    expect(data(r)).toMatchObject({ state: "reset", ready: false, mail_failed: false });
    expect([await twoFactorOn(c), await live(c)]).toEqual([false, 0]);
    expect(await t.row("select state from inquiries where id = $1", [c.id])).toEqual({ state: "done" });
    const adminEmail = (await authOf(c.w.admin)).email;
    expect(
      mails
        .slice(n0)
        .map((m) => m.to)
        .sort(),
    ).toEqual([c.email, adminEmail].sort());
    for (const sql of [
      "select ops_member_id as by, target_id as whom, payload as p from ops_audit_events where target_tenant_id = $1 and action = 'two_factor.reset'",
      "select actor_member_id as by, target_id as whom, payload as p from audit_events where tenant_id = $1 and action = 'two_factor.reset'",
    ]) {
      const e = (await t.f.admin.query<{ by: string; whom: string; p: { reason: string } }>(sql, [c.w.tenantId])).rows;
      expect(e).toHaveLength(1);
      expect([e[0]!.by, e[0]!.whom]).toEqual([lead.id, c.p.id]);
      for (const s of ["本人と確かめた", "登録のメールの番号が合った", "管理者 外す", WHY])
        expect(e[0]!.p.reason).toContain(s);
    }
    const bell =
      "select count(*) as n from notifications where event_kind_id = 'security.two_factor_reset' and member_id = $1";
    expect([await t.n(bell, [c.w.admin.id]), await t.n(bell, [c.p.id])]).toEqual([1, 0]);
    expect(
      await t.n(
        "select count(*) as n from security_events where member_id = $1 and kind_id = 'two_factor_reset_by_ops'",
        [c.p.id],
      ),
    ).toBe(1);
  });

  it("K2045-API-031 二重：2 人が同時に外しても 200 は 1 つで、もう 1 つは 409・E-OPS-032。記録もメールも 1 回分", async () => {
    const c = await helped("二重");
    await verified(c);
    const n0 = mails.length;
    const rs = await Promise.all([reset(c), reset(c)]);
    expect(rs.map((r) => r.status).sort()).toEqual([200, 409]);
    expect(rs.find((r) => r.status === 409)!.b["code"]).toBe("E-OPS-032");
    expect(await logs(c, "two_factor.reset")).toEqual({ ops: 1, ws: 1 });
    expect(mails.length - n0).toBe(2);
    expect((await refuse(c)).b["code"], "外した後に断る").toBe("E-OPS-032");
  });

  it("K2045-API-032 消せない記録：外した記録は、運営の記録も会社の記録も、直す・消すが断られる", async () => {
    const c = await helped("消せない");
    await verified(c);
    await reset(c);
    for (const [table, col] of [
      ["ops_audit_events", "target_tenant_id"],
      ["audit_events", "tenant_id"],
    ] as const) {
      await expect(
        t.f.admin.query(`update ${table} set payload = '{}'::jsonb where ${col} = $1`, [c.w.tenantId]),
        table,
      ).rejects.toThrow();
      await expect(t.f.admin.query(`delete from ${table} where ${col} = $1`, [c.w.tenantId]), table).rejects.toThrow();
    }
  });

  it("K2045-API-033 外した・断った後のメールを送れない：済んだ事は戻さず 200 で、mail_failed が真", async () => {
    const c = await helped("知らせ");
    await verified(c);
    failTo.add(c.email);
    quiet();
    const r = await reset(c);
    expect([r.status, data(r)["mail_failed"]]).toEqual([200, true]);
    expect(await twoFactorOn(c)).toBe(false);
  });

  it("K2045-API-034 断る：200。2 段階認証もログインもそのまま・記録に理由が残る・本人にメール。もう外せない（409）が、本人はもう一度問い合わせられる", async () => {
    const c = await helped("断る");
    const n0 = mails.length;
    const r = await refuse(c);
    expect(r.status, JSON.stringify(r.b)).toBe(200);
    expect(data(r)).toMatchObject({ state: "refused", closed: { reason: "会社の人が知らないと答えた" } });
    expect(mails.slice(n0).map((m) => m.to)).toEqual([c.email]);
    expect([await twoFactorOn(c), await live(c)]).toEqual([true, 1]);
    expect(await logs(c, "two_factor_help.refuse")).toEqual({ ops: 1, ws: 1 });
    expect((await reset(c)).b["code"]).toBe("E-OPS-032");
    await t.f.admin.query("select app.two_factor_help_request($1, null, 'JP')", [c.authId]);
    expect(
      await t.n("select count(*) as n from app.two_factor_helps where auth_user_id = $1 and state = 'open'", [
        c.authId,
      ]),
    ).toBe(1);
  });
});

describe("K-2045 だれができるか", () => {
  it("K2045-API-035 ログインなしは 401。会社の人（管理者でも）と、問い合わせを持たない運営の人は 7 口とも 403。何も変わらない", async () => {
    const c = await helped("役");
    const noInquiry = await t.ops("運営の人だけ", ["ops_people"]);
    for (const [who, status] of [
      [null, 401],
      [c.w.admin, 403],
      [noInquiry, 403],
    ] as const)
      for (const call of all(c, who)) expect((await call()).status).toBe(status);
    expect(await t.row("select state, code_sent_at from app.two_factor_helps where inquiry_id = $1", [c.id])).toEqual({
      state: "open",
      code_sent_at: null,
    });
  });

  it("K2045-API-036 問い合わせだけの運営の人は、確かめがそろっていても外せず、要る確かめも変えられない（403）。外すは本人確認の取り直しが要る（取り直していない・16 分前は 403・STEP_UP_REQUIRED）", async () => {
    const c = await helped("外せる役");
    await verified(c);
    expect((await reset(c, staff)).status).toBe(403);
    expect(
      (await go(staff, "PUT", "/ops/recovery_settings", { code_required: true, contact_required: false })).status,
    ).toBe(403);
    const plain = await go(lead, "POST", at(c.id, "reset"), { reason: "本人と確かめた" });
    const late = await reset(c, lead, 16 * 60);
    for (const x of [plain, late]) expect([x.status, x.b["code"]]).toEqual([403, "STEP_UP_REQUIRED"]);
    expect(await twoFactorOn(c)).toBe(true);
  });

  it("K2045-API-037 運営の人は、自分の口座の頼みを自分では扱えない（403）", async () => {
    const c = await helped("自分");
    await verified(c);
    await t.f.admin.query(
      "insert into tenant_memberships (tenant_id, member_id, auth_user_id, role, status) values ($1, $2, $3, 'member', 'active')",
      [OPS_TENANT, lead.id, c.authId],
    );
    try {
      expect((await reset(c)).status).toBe(403);
    } finally {
      await t.f.admin.query("delete from tenant_memberships where member_id = $1", [lead.id]);
    }
    expect(await twoFactorOn(c)).toBe(true);
  });

  it("K2045-API-038 ほかの人が担当している：番号・会社への確かめ・断るは 409・E-OPS-005 で何も書かない", async () => {
    const c = await helped("担当");
    await t.f.admin.query("update inquiries set assignee_ops_member_id = $2 where id = $1", [c.id, lead.id]);
    const n0 = mails.length;
    for (const x of [await send(c), await check(c, "12345678"), await contact(c, c.w.admin.id), await refuse(c)])
      expect([x.status, x.b["code"]]).toEqual([409, "E-OPS-005"]);
    expect(mails.length).toBe(n0);
    expect((await send(c, lead)).status, "担当の人").toBe(201);
  });

  it("K2045-API-039 無い問い合わせ・2 段階認証の頼みでない問い合わせ・消した問い合わせは 404。uuid でない id と欄の形違い（番号のけた・確かめ方・空の理由・知らない欄）は 422", async () => {
    const w = await t.ws("無い");
    const plain = await t.inquiry(w, { state: "open" });
    const gone = await helped("消した");
    await t.f.admin.query("update inquiries set deleted_at = now() where id = $1", [gone.id]);
    for (const id of [randomUUID(), plain, gone.id])
      for (const call of all({ id }, lead).slice(0, 5)) expect((await call()).status).toBe(404);
    for (const call of all({ id: "not-a-uuid" }, lead).slice(0, 5)) expect((await call()).status).toBe(422);
    const c = await helped("形");
    for (const [method, tail, body] of [
      ["POST", "code", { email: "a@example.test" }],
      ["POST", "code/check", { code: "1234" }],
      ["POST", "code/check", {}],
      ["PUT", "contact", { contact_id: c.w.admin.id, method: "sms", note: WHY }],
      ["POST", "reset", { reason: "　" }],
      ["POST", "refuse", { reason: "あ".repeat(501) }],
    ] as const)
      expect((await go(lead, method, at(c.id, tail), body, STEP)).status, `${tail} ${JSON.stringify(body)}`).toBe(422);
  });
});

describe("K-2045 要る確かめの設定・上限・故障", () => {
  it("K2045-API-040 設定：はじめは 2 つとも必須。1 つを任意にすると、残りの 1 つがそろえば外せる。変えた事は運営の記録に残る。2 つとも任意は 422", async () => {
    const read = await go(staff, "GET", "/ops/recovery_settings");
    expect([read.status, read.b.data]).toEqual([200, { code_required: true, contact_required: true }]);
    const both = await go(lead, "PUT", "/ops/recovery_settings", { code_required: false, contact_required: false });
    expect(both.status).toBe(422);
    const count = () =>
      t.n(
        "select count(*) as n from ops_audit_events where action = 'two_factor_help.settings' and ops_member_id = $1",
        [lead.id],
      );
    const n0 = await count();
    const next = { code_required: true, contact_required: false };
    const put = await go(lead, "PUT", "/ops/recovery_settings", next);
    expect([put.status, put.b.data]).toEqual([200, next]);
    await go(lead, "PUT", "/ops/recovery_settings", next);
    expect(await count(), "同じ値では書かない").toBe(n0 + 1);
    const c = await helped("設定");
    await send(c);
    expect(data(await check(c, codeIn(c.email)))["ready"]).toBe(true);
    expect((await reset(c)).status).toBe(200);
  });

  it("K2045-API-041 上限（回数）：運営の 7 口とも、上限を超えると 429・retry_after_sec", async () => {
    const c = await helped("回数");
    const names = [
      "sendOpsRecoveryCode",
      "checkOpsRecoveryCode",
      "saveOpsRecoveryContact",
      "resetOpsTwoFactor",
      "refuseOpsRecovery",
      "getOpsRecoverySettings",
      "updateOpsRecoverySettings",
    ];
    const who = await t.ops("回数", ["inquiry", "ops_people"]);
    const before = { ...t.f.limits };
    for (const n of names) t.f.limits[n] = 1;
    try {
      for (const [i, call] of all({ id: c.id }, who).entries()) {
        await call();
        const r = await call();
        expect(r.status, names[i]).toBe(429);
        expect(Number(r.b["retry_after_sec"])).toBeGreaterThan(0);
      }
    } finally {
      for (const n of names) {
        if (before[n] === undefined) delete t.f.limits[n];
        else t.f.limits[n] = before[n]!;
      }
    }
  });

  it("K2045-API-042 DB の関数が使えない：503・E-PAGE-003 で、2 段階認証はそのまま", async () => {
    const c = await helped("故障");
    await verified(c);
    const back = await t.breakFn("app.ops_two_factor_reset(uuid, text)");
    quiet();
    try {
      const r = await reset(c);
      expect([r.status, r.b["code"]]).toEqual([503, "E-PAGE-003"]);
    } finally {
      await back();
    }
    expect(await twoFactorOn(c)).toBe(true);
  });

  it("K2045-API-043 会社の記録：2 つの会社に入っている人を外すと、両方の会社に記録が残る。確かめた相手の名前は、その相手の会社の記録にだけ出る", async () => {
    const c = await helped("甲");
    const b = await t.ws("乙");
    const pb = await t.member(b, "本人 乙", { authEmail: null });
    await t.f.admin.query("update tenant_memberships set auth_user_id = $2 where member_id = $1", [pb.id, c.authId]);
    await verified(c);
    expect((await reset(c)).status).toBe(200);
    const reasonIn = async (tenant: string) =>
      (await t.row<{ r: string }>(
        "select payload ->> 'reason' as r from audit_events where tenant_id = $1 and action = 'two_factor.reset'",
        [tenant],
      ))!.r;
    expect(await reasonIn(c.w.tenantId)).toContain("管理者 甲");
    const inB = await reasonIn(b.tenantId);
    expect(inB).toContain("会社の管理者に確かめた");
    expect(inB).not.toContain("管理者 甲");
    expect(inB).not.toContain(WHY);
  });
});
