// K-2045「2 段階認証で入れなくなった：運営に問い合わせる」（契約の口 requestRecoveryHelp・本物の DB・本物のログインの部品）。
//   前の道「会社の管理者に頼む」（K-305 の requestAdminRecovery）は無くした。その行はこのファイルの行に置き換えた（11_tickets/K-2045.md）。
//   テストの名前の頭の行 ID（K2045-API-001〜・K2045-DB-…）は 11_tickets/K-2045.md の表と 1 対 1。
//   土台は login.harness.ts（本番と同じ bootApi・確定した本人 makeUser・関門 C6 の偽の送出先 mails／failMailTo・待ちの印 pendingOf）。
//   時刻は眠らずに、DB の行の時刻をずらして進める
import { describe, expect, it } from "vitest";
import type pg from "pg";
import { PW, failMailTo, mails, pendingOf, setPendingExpiry, setupLogin, type User } from "./login.harness.js";

const HELP = "/api/v1/auth/recovery/help";
const OPS_EMAIL = "ops-login@example.com"; // 土台（login.harness.ts）の config.opsEmail
const OPS_TENANT = "00000000-0000-4000-8000-000000000001";
const h = setupLogin("k2045");

const ask = (body: unknown, ip?: string) => h.req("POST", HELP, body, ip ? { ip } : {});
const received = async (r: Response) => {
  expect(r.status, await r.clone().text()).toBe(201);
  expect((await h.json(r)).data, "答えは受け付けた事だけ").toEqual({ received: true });
};
const helps = async (u: User) =>
  (
    await h.admin.query<{ state: string; inquiry_id: string; tenant_id: string; member_id: string }>(
      "select state, inquiry_id, tenant_id, member_id from app.two_factor_helps where auth_user_id = $1 order by requested_at",
      [u.userId],
    )
  ).rows;
const bodies = async (inquiryId: string) =>
  (
    await h.admin.query<{ body: string }>(
      "select m.body from messages m join inquiries q on q.conversation_id = m.conversation_id where q.id = $1 order by m.created_at, m.id",
      [inquiryId],
    )
  ).rows.map((x) => x.body);
const events = async (u: User) =>
  Number(
    (
      await h.admin.query<{ n: string }>(
        "select count(*) as n from security_events where member_id = $1 and kind_id = 'two_factor_help_requested'",
        [u.memberId],
      )
    ).rows[0]!.n,
  );
const mailsTo = (e: string) => mails.filter((m) => m.to === e);
const person = (tag: string) => h.makeUser(tag, { twoFactor: true });

describe("K-2045 運営に問い合わせる：届く", () => {
  it("K2045-API-001 待ちの印あり・文なし：201・received だけ。運営の受信箱に本人の口座に結んだ問い合わせが 1 件・安全の出来事が 1 行・本人の登録のメールに受け付けが 1 通", async () => {
    const u = await person("ok");
    await received(await ask({ pending: await pendingOf(h, u) }));
    const [x, ...rest] = await helps(u);
    expect(rest).toHaveLength(0);
    expect(x).toMatchObject({ state: "open", tenant_id: u.tenantId, member_id: u.memberId });
    const q = (
      await h.admin.query("select state, topic_key, opened_by_member_id from inquiries where id = $1", [x!.inquiry_id])
    ).rows[0];
    expect(q).toEqual({ state: "open", topic_key: "trouble", opened_by_member_id: u.memberId });
    expect(await bodies(x!.inquiry_id)).toHaveLength(1);
    expect(await events(u)).toBe(1);
    expect(mailsTo(u.email)).toHaveLength(1);
    expect(mailsTo(u.email)[0]!.text).toContain(OPS_EMAIL);
  });

  it("K2045-API-002 同じ頼みの重なり：開いている間は問い合わせを増やさない。文を書けばやり取りに足し、文なしなら何も足さない。答えはどれも同じで、メールは最初の 1 通だけ", async () => {
    const u = await person("again");
    await received(await ask({ pending: await pendingOf(h, u), note: "ＰＣも替えました" }));
    await received(await ask({ pending: await pendingOf(h, u) }));
    await received(await ask({ pending: await pendingOf(h, u), note: "急いでいます" }));
    const rows = await helps(u);
    expect(rows).toHaveLength(1);
    expect(await bodies(rows[0]!.inquiry_id), "打ったままの字で残る").toEqual(["ＰＣも替えました", "急いでいます"]);
    expect(mailsTo(u.email)).toHaveLength(1);
    expect(await events(u)).toBe(1);
  });

  it("K2045-API-003 2 つのタブで同時に送る：どちらも 201。開いている頼みは 1 件だけ", async () => {
    const u = await person("race");
    const [a, b] = [await pendingOf(h, u), await pendingOf(h, u)];
    for (const r of await Promise.all([ask({ pending: a }), ask({ pending: b })])) await received(r);
    expect(await helps(u)).toHaveLength(1);
    expect(mailsTo(u.email)).toHaveLength(1);
  });

  it("K2045-API-004 問い合わせた後でも、コードが見つかれば同じ待ちの印で入れる（問い合わせは待ちの印を使い終わりにしない）", async () => {
    const u = await person("found");
    const pending = await pendingOf(h, u);
    await received(await ask({ pending }));
    const r = await h.verifyCode({ pending, backup_code: u.backupCodes![0]! });
    expect(r.status, await r.clone().text()).toBe(201);
  });

  it("K2045-API-005 受け付けのメールを送れない：それでも 201 で、問い合わせは残る", async () => {
    const u = await person("mailfail");
    const pending = await pendingOf(h, u);
    failMailTo.add(u.email);
    try {
      await h.captureLogs(async () => received(await ask({ pending })));
    } finally {
      failMailTo.delete(u.email);
    }
    expect(await helps(u)).toHaveLength(1);
  });
});

describe("K-2045 運営に問い合わせる：断る・漏らさない", () => {
  it("K2045-API-006 待ちの印が切れた・でたらめ：401・E-AUTH-013。問い合わせを作らず、何も送らない", async () => {
    const u = await person("expired");
    const t = await pendingOf(h, u);
    await setPendingExpiry(h, u.userId, "now() - interval '1 second'");
    const sent = mails.length;
    for (const pending of [t, "garbage-token-0000"]) {
      const r = await ask({ pending });
      expect(r.status, await r.clone().text()).toBe(401);
      expect((await h.json(r))["code"]).toBe("E-AUTH-013");
    }
    expect(await helps(u)).toHaveLength(0);
    expect(mails.length).toBe(sent);
  });

  it("K2045-API-007 待ちの印の欄が無い・空・文字でない・知らない欄・1,000 字を超える文：422。何も書かない", async () => {
    const u = await person("input");
    const pending = await pendingOf(h, u);
    for (const body of [
      {},
      { pending: "" },
      { pending: "   " },
      { pending: 12345 },
      { pending, email: u.email },
      { pending, note: 1 },
      { pending, note: "あ".repeat(1001) },
    ])
      expect((await ask(body)).status, JSON.stringify(body).slice(0, 60)).toBe(422);
    expect(await helps(u)).toHaveLength(0);
  });

  it("K2045-API-008 送りすぎ：24 時間に 5 通まで。6 通目は 429・待つ秒数で、何も足さない。24 時間たてばまた書ける", async () => {
    const u = await person("many");
    for (let i = 1; i <= 5; i += 1) await received(await ask({ pending: await pendingOf(h, u), note: `${i} 通目` }));
    const over = await ask({ pending: await pendingOf(h, u), note: "6 通目" });
    expect(over.status).toBe(429);
    const sec = Number((await h.json(over))["retry_after_sec"]);
    expect(sec > 0 && sec <= 86_400).toBe(true);
    const id = (await helps(u))[0]!.inquiry_id;
    expect(await bodies(id)).toHaveLength(5);
    await h.admin.query(
      "update messages set created_at = created_at - interval '25 hours' where conversation_id = (select conversation_id from inquiries where id = $1)",
      [id],
    );
    await received(await ask({ pending: await pendingOf(h, u), note: "次の日" }));
    expect(await bodies(id)).toHaveLength(6);
  });

  it("K2045-API-009 入れる会社が無い人（待ちの印を取った後に止められた）：ログインと同じ 403・E-AUTH-007。問い合わせを作らない", async () => {
    const u = await person("blocked");
    const pending = await pendingOf(h, u);
    await h.admin.query("update members set suspended_at = now(), suspended_by = id where id = $1", [u.memberId]);
    const r = await ask({ pending });
    expect(r.status, await r.clone().text()).toBe(403);
    expect((await h.json(r))["code"]).toBe("E-AUTH-007");
    expect(await helps(u)).toHaveLength(0);
  });

  it("K2045-API-010 1 分に 11 回（同じ IP）：11 回目は 429・待つ秒数", async () => {
    const ip = h.nextIp();
    for (let i = 0; i < 10; i += 1) expect((await ask({ pending: "garbage" }, ip)).status, `${i + 1} 回目`).toBe(401);
    const r = await ask({ pending: "garbage" }, ip);
    expect(r.status).toBe(429);
    expect(Number((await h.json(r))["retry_after_sec"])).toBeGreaterThan(0);
  });

  it("K2045-API-011 ログと受け付けのメール：本人のメール（ログ）・待ちの印・書いた文・パスワード・IP が出ない", async () => {
    const u = await person("log");
    const pending = await pendingOf(h, u);
    const note = "人に見せない文 k2045";
    const log = await h.captureLogs(async () => received(await ask({ pending, note }, "192.0.2.206")));
    for (const s of [u.email, pending, note, "192.0.2.206"]) expect(log).not.toContain(s);
    const m = mailsTo(u.email)[0]!;
    for (const s of [PW, pending, note, "192.0.2.206"]) expect(`${m.subject}\n${m.text}`).not.toContain(s);
  });

  it("K2045-API-012 問い合わせを書く関数が使えない：500・E-PAGE-003。メールも送らない", async () => {
    const u = await person("down");
    const pending = await pendingOf(h, u);
    const sent = mails.length;
    const sig = "app.two_factor_help_request(text, text, text)";
    await h.admin.query(`revoke execute on function ${sig} from kaname_app`);
    try {
      await h.captureLogs(async () => {
        const r = await ask({ pending });
        expect([r.status, (await h.json(r))["code"]]).toEqual([500, "E-PAGE-003"]);
      });
    } finally {
      await h.admin.query(`grant execute on function ${sig} to kaname_app`);
    }
    expect(mails.length).toBe(sent);
    expect(await helps(u)).toHaveLength(0);
  });
});

describe("K-2045 運営が外した後のログイン", () => {
  /** 運営の人の文脈で DB の関数を 1 回呼ぶ（口の振る舞いは F12/ops-recovery.test.ts が見る） */
  const asOps = async (memberId: string, fn: (c: pg.PoolClient) => Promise<void>) => {
    const c = await h.admin.connect();
    try {
      await c.query("begin");
      await c.query("select set_config('app.user_id', $1, true), set_config('app.role', 'ops', true)", [memberId]);
      await fn(c);
      await c.query("commit");
    } catch (e) {
      await c.query("rollback");
      throw e;
    } finally {
      c.release();
    }
  };

  it("K2045-API-013 外した後：前のログインは全部切れ、2 段階の鍵とリカバリーコードと待ちの印は消える。次はパスワードだけで入り、付けるまで先へ進めない", async () => {
    const u = await person("after");
    const before = await h.verifyCode({ pending: await pendingOf(h, u), backup_code: u.backupCodes![0]! });
    const token = String((await h.json(before)).data!["token"]);
    expect(await h.resolves(token)).toBe(true);
    const pending = await pendingOf(h, u);
    await received(await ask({ pending }));
    const inquiry = (await helps(u))[0]!.inquiry_id;

    const scope = (
      await h.admin.query<{ id: string }>(
        "insert into scopes (tenant_id, name, ticket_prefix) values ($1, $2, '') returning id",
        [OPS_TENANT, `${h.run} 運営`],
      )
    ).rows[0]!.id;
    const ops = (
      await h.admin.query<{ id: string }>(
        "insert into members (tenant_id, scope_id, kind_id, display_name) values ($1, $2, 'human', '運営 佐野') returning id",
        [OPS_TENANT, scope],
      )
    ).rows[0]!.id;
    await h.admin.query("insert into ops_members (tenant_id, member_id, caps) values ($1, $2, $3)", [
      OPS_TENANT,
      ops,
      ["inquiry", "ops_people"],
    ]);
    try {
      // 確かめがそろった形にして、外す関数だけを呼ぶ
      await h.admin.query(
        "update app.two_factor_helps set code_sent_at = now(), code_checked_at = now(), contact_kind = 'admin', contact_tenant_id = tenant_id, contact_name = '管理者', contact_method = 'phone', contact_note = '確かめた', contact_at = now() where inquiry_id = $1",
        [inquiry],
      );
      await asOps(ops, async (c) => {
        const v = (await c.query("select app.ops_two_factor_reset($1, '本人と確かめた') as v", [inquiry])).rows[0]!.v;
        expect(v.error).toBeUndefined();
      });
    } finally {
      await h.admin.query("delete from ops_members where member_id = $1", [ops]);
    }
    expect(await h.resolves(token), "前のログインは切れる").toBe(false);
    expect([await h.liveSessions(u.memberId), await h.authSessions(u.userId)]).toEqual([0, 0]);
    const left = await h.admin.query('select 1 from kaname_auth."twoFactor" where "userId" = $1', [u.userId]);
    expect(left.rowCount, "鍵とリカバリーコードの行").toBe(0);
    expect((await h.verifyCode({ pending, backup_code: u.backupCodes![1]! })).status, "前の待ちの印").toBe(401);

    // 土台の verifiedUser が置く試験の鍵（パスキー）を外す：ここで見るのは、パスワードだけになった人
    await h.admin.query('delete from kaname_auth.passkey where "userId" = $1', [u.userId]);
    const again = await h.signIn(u.email);
    expect(again.status, await again.clone().text()).toBe(201);
    const d = (await h.json(again)).data!;
    expect([d["two_factor"], typeof d["token"]]).toEqual([false, "string"]);
    const list = await h.req("GET", "/api/v1/tickets", undefined, {
      headers: { authorization: `Bearer ${String(d["token"])}` },
    });
    expect([list.status, (await h.json(list))["code"]]).toEqual([403, "MFA_REQUIRED"]);
  });
});

describe("K-2045 DB の守り", () => {
  it("K2045-DB-001 頼みと決めの表は、アプリの役から読めも書けもしない。関数は誰でも（PUBLIC）は呼べず、管理者に頼む関数は無い", async () => {
    for (const t of ["app.two_factor_helps", "app.two_factor_help_settings"])
      for (const p of ["select", "insert", "update", "delete"]) {
        const r = await h.admin.query<{ ok: boolean }>("select has_table_privilege('kaname_app', $1, $2) as ok", [
          t,
          p,
        ]);
        expect(r.rows[0]!.ok, `${t} ${p}`).toBe(false);
      }
    const fns = (
      await h.admin.query<{ name: string; app: boolean; acl: string | null }>(
        `select p.proname as name, has_function_privilege('kaname_app', p.oid, 'execute') as app, p.proacl::text as acl
           from pg_proc p where p.pronamespace = 'app'::regnamespace
            and (p.proname like '%two_factor_help%' or p.proname in ('ops_two_factor_reset', 'request_admin_recovery'))`,
      )
    ).rows;
    expect(fns.map((f) => f.name)).not.toContain("request_admin_recovery");
    for (const f of fns) expect(f.acl ?? "=X/", f.name).not.toMatch(/(^|[{,])=X/);
    expect(
      fns
        .filter((f) => f.app)
        .map((f) => f.name)
        .sort(),
    ).toEqual([
      "ops_two_factor_help",
      "ops_two_factor_help_code_check",
      "ops_two_factor_help_code_send",
      "ops_two_factor_help_contact",
      "ops_two_factor_help_refuse",
      "ops_two_factor_help_settings",
      "ops_two_factor_help_settings_set",
      "ops_two_factor_reset",
      "two_factor_help_request",
    ]);
  });
});
