// 運営の筋を端から端まで押す試験（K-2068 の P-20〜P-25）の手つき：運営の人の席を開く・本人確認の取り直しを通す・表と記録の行を拾う・
//   試験だけのプランを自分の会社に付けて戻す・2 段階認証を外してもらう筋（PC と iPhone で同じ）。
//   口は差し替えない。DB に直に置くのは、試験だけのプラン・使った量・配った状態の中身だけ（どれも自分の会社と自分の名前だけ。終わりに消す）
import { devices, expect, type Browser, type BrowserContextOptions, type Locator, type Page } from "@playwright/test";
import { admin, API, enableTotpViaApi, hideRealBridge, PW, totp, uniq } from "./api";
import { expectArrived } from "./arrive";
import { kPick } from "./kselect";
import type { Mailbox } from "./mailbox";
import { ownIp, type Newcomer } from "./newcomer";
import { btn, dialogOf } from "./ops-dpa";
import { dropOps, enterOps, opsPerson, OPS_TENANT, type OpsPerson } from "./ops-person";
import { teammate } from "./prep";
import { openScreen, watchPage, type Watch } from "./screen-watch";

// ---------------------------------------------------------------- 運営の人の席
export interface OpsDesk {
  person: OpsPerson;
  page: Page;
  token: string;
  watch: Watch;
  /** 席を閉じ、運営の人の行を外す */
  close: () => Promise<void>;
}
interface DeskOptions {
  /** できることを絞る（渡さなければ 9 つ全部） */
  caps?: readonly string[];
  context?: BrowserContextOptions;
  /** 頁を開く前に文脈へ足す手当て（iPhone の形の台で http を開く時） */
  prepare?: (page: Page) => Promise<void>;
}
/** 運営の人を 1 人作り、自分の文脈で本物のログイン（パスキー）から入る */
export async function opsDesk(browser: Browser, tag: string, o: DeskOptions = {}): Promise<OpsDesk> {
  const person = await opsPerson(tag);
  if (o.caps) await admin("update ops_members set caps = $2 where member_id = $1", [person.memberId, [...o.caps]]);
  const ctx = await browser.newContext(o.context ?? {});
  const close = async (): Promise<void> => {
    await ctx.close();
    await dropOps(person);
  };
  try {
    const page = await ctx.newPage();
    await o.prepare?.(page);
    await ownIp(ctx, 75);
    await hideRealBridge(page);
    const watch = watchPage(page);
    const token = await enterOps(page, person);
    return { person, page, token, watch, close };
  } catch (e) {
    await close();
    throw e;
  }
}

/** 本人確認の取り直しの小窓を、運営の人のパスキーで通す */
export async function passKeyAgain(page: Page): Promise<void> {
  const d = dialogOf(page, "本人か確かめます");
  await btn(d, "パスキーで確かめる").click();
  await expect(d, "確かめられたら小窓が閉じる").toHaveCount(0);
}

export async function tenantOf(memberId: string): Promise<string> {
  const [m] = await admin<{ t: string }>("select tenant_id as t from members where id = $1", [memberId]);
  if (!m) throw new Error("その人の会社が無い");
  return m.t;
}

/** 運営のキーを初めて許可する。会社が「運営マネージド」を選ぶ前は、運営の画面の行に「許可する」が出ない（「不要」のまま）ので、本物の口で許可する */
export async function permitFirst(ops: OpsDesk, tenantId: string): Promise<void> {
  const status = await ops.page.evaluate(
    async ([url, token, key]) => {
      const r = await fetch(url, {
        method: "PUT",
        headers: { "content-type": "application/json", authorization: `Bearer ${token}`, "idempotency-key": key },
        body: JSON.stringify({ allowed: true }),
      });
      return r.status;
    },
    [`${API}/api/v1/ops/workspaces/${tenantId}/llm_permit`, ops.token, `k2068-${uniq()}`] as const,
  );
  expect(status, "運営のキーを許可できる").toBe(200);
}

// ---------------------------------------------------------------- 表と記録の行
/** 幅で表か組のどちらかだけが見える表（RespTable）から、いま見えている方の行を字で拾う */
export function respRow(page: Page, caption: string, ...texts: (string | RegExp)[]): Locator {
  const table = page.locator(".k-f12-rt").filter({ has: page.locator(`ul[aria-label="${caption}"]`) });
  const rows = table.locator("tr:visible, li.k-f12-rt-card:visible");
  return texts.reduce<Locator>((at, hasText) => at.filter({ hasText }), rows);
}
/** 運営の記録（/ops/audit）を開き、その会社の行だけに絞る */
export async function openOpsAudit(page: Page, company: string): Promise<void> {
  await openScreen(page, { path: "/ops/audit", h1: "運営の記録" });
  await page.locator('input[name="q-log"]').fill(company);
}
/** 会社の記録を開いて札「運営がしたこと」で絞り、運営の人がした事の文が全部出ている事を見る */
export async function companySeesOps(page: Page, who: string, lines: readonly string[]): Promise<void> {
  await openScreen(page, { path: "/audit", h1: "記録" });
  await btn(page.getByRole("group", { name: "札で絞る", exact: true }), "運営がしたこと").click();
  await expectArrived(page, /\/audit\?kind=ops$/, { message: "札「運営がしたこと」で絞れる" });
  for (const line of lines) {
    const row = page
      .locator("li.k-f10w-entry")
      .filter({ hasText: "（Kaname の運営）" })
      .filter({ hasText: who })
      .filter({ hasText: line });
    await expect(row.first(), `会社の記録に「${line}」`).toBeVisible();
  }
}

// ---------------------------------------------------------------- 試験だけのプラン（自分の会社にだけ付ける）
export interface OwnPlan {
  id: string;
  name: string;
  /** 会社の契約を元に戻し、プランを消す */
  drop: () => Promise<void>;
}
/** 試験だけのプランを 1 つ置いて会社に付ける。man は運営が用意する API の月の上限（万）。無ければ上限の行を持たない。
 *  人数の上限は必ず数で入れる（上限なしのプランが在ると、ほかの会社の設定「プランと支払い」が読めなくなる） */
export async function ownPlan(tenantId: string, name: string, man?: number): Promise<OwnPlan> {
  const [plan] = await admin<{ id: string }>(
    `insert into plans (tenant_id, key, name, price_monthly, limits, current_version)
     values ($1, $2, $3, 0, '{"members": 50}'::jsonb, 1) returning id`,
    [OPS_TENANT, `k2068-${uniq()}`, name],
  );
  const id = plan!.id;
  const quotas =
    man === undefined
      ? []
      : [
          {
            key: "llm_managed",
            label: "運営が用意する API の上限（月）",
            amount: man,
            unit: "万トークン相当",
            note: "",
          },
        ];
  await admin(
    `insert into plan_versions (plan_id, version, price_monthly, member_limit, quotas, released_at)
     values ($1, 1, 0, 50, $2::jsonb, now())`,
    [id, JSON.stringify(quotas)],
  );
  const before = await admin<{ id: string }>(
    "update subscriptions set ended_at = now() where tenant_id = $1 and ended_at is null returning id",
    [tenantId],
  );
  await admin(
    "insert into subscriptions (tenant_id, plan_id, status_id, started_at) values ($1, $2, 'active', now())",
    [tenantId, id],
  );
  const drop = async (): Promise<void> => {
    await admin("delete from ops_llm_limits where plan_id = $1", [id]);
    await admin("delete from subscriptions where plan_id = $1", [id]);
    await admin("update subscriptions set ended_at = null where id = any($1::uuid[])", [before.map((x) => x.id)]);
    await admin("delete from plan_versions where plan_id = $1", [id]);
    await admin("delete from plans where id = $1", [id]);
  };
  return { id, name, drop };
}

/** 画面から足したプランを、案ごと消す（決める前の、まだ出ていない行も）。案は運営の人を指すので、席を閉じる前に呼ぶ */
export async function dropPlanNamed(name: string): Promise<void> {
  const plans = await admin<{ id: string; key: string }>(
    "select id, key from plans where tenant_id = $1 and name = $2",
    [OPS_TENANT, name],
  );
  for (const { id, key } of plans) {
    await admin("delete from plan_versions where plan_id = $1", [id]);
    await admin("delete from ops_plan_proposals where plan_id = $1", [id]);
    await admin("update ops_mcp_plan_caps set closed = closed - $2::text where tenant_id = $1 and closed ? $2::text", [
      OPS_TENANT,
      key,
    ]);
    await admin("delete from plans where id = $1", [id]);
  }
}

// ---------------------------------------------------------------- 配るもの（自分の会社にだけ配った形で置く）
export interface OwnCatalog {
  skill: { id: string; name: string };
  hook: { id: string; name: string };
  template: { id: string; name: string };
  drop: () => Promise<void>;
}
/** 版 1 を配った形のスキル・フック・テンプレを 1 つずつ置く。種の行は触らない（全部の会社に効くので）。
 *  スキルとテンプレは試験だけのプランへ、フックは自分の会社だけにかける */
export async function ownCatalog(tenantId: string, planId: string): Promise<OwnCatalog> {
  const mark = uniq();
  const ids: string[] = [];
  const drop = async (): Promise<void> => {
    await admin("delete from member_skill_uses where distribution_id = any($1::uuid[])", [ids]);
    await admin("delete from member_skill_runs where distribution_id = any($1::uuid[])", [ids]);
    await admin("delete from tenant_distributions where distribution_id = any($1::uuid[])", [ids]);
    await admin("delete from distribution_versions where distribution_id = any($1::uuid[])", [ids]);
    await admin("delete from distributions where id = any($1::uuid[])", [ids]);
  };
  const put = async (kind: "skill" | "hook" | "template", name: string, snapshot: object) => {
    const [d] = await admin<{ id: string }>(
      `insert into distributions (tenant_id, kind_id, key, name, current_version, plan_ids, is_locked)
       values ($1, $2, $3, $4, 1, $5::uuid[], false) returning id`,
      [OPS_TENANT, kind, `k2068_${kind}_${mark}`, name, kind === "hook" ? null : [planId]],
    );
    const id = d!.id;
    ids.push(id);
    await admin(
      `insert into distribution_versions (distribution_id, version, snapshot, released_at, change_reason)
       values ($1, 1, $2::jsonb, now(), '最初の版')`,
      [id, JSON.stringify(snapshot)],
    );
    await admin("insert into app.ops_catalog_items (distribution_id) values ($1)", [id]);
    if (kind !== "hook")
      await admin("insert into tenant_distributions (tenant_id, distribution_id, enabled) values ($1, $2, true)", [
        tenantId,
        id,
      ]);
    return { id, name };
  };
  try {
    const skill = await put("skill", `議事録をまとめる ${mark}`, {
      summary: "議事録を 1 枚にまとめる",
      does: "議事録を読みやすくする",
      out: "none",
      body: { what: "議事録を読みやすくする", steps: [], checks: [], done: "" },
      folder: {
        slug: `k2068-${mark.toLowerCase().replace(/[^a-z0-9-]/g, "")}`,
        description: "議事録をまとめる時に使う",
        refs: [],
        scripts: [],
        tries: [],
        tried: false,
      },
      templates: [],
    });
    const hook = await put("hook", `送る前に確かめる ${mark}`, {
      action: "approve",
      scope: "workspace",
      target_id: tenantId,
      message: "送る前に確かめてください。",
      why: "誤って送らないため",
      cond: "外に送る時",
      from: null,
      to: null,
    });
    const template = await put("template", `お礼のメール ${mark}`, {
      base: "",
      design: { kind: "mail", subject: "お礼", paragraphs: ["本日はありがとうございました。"] },
    });
    return { skill, hook, template, drop };
  } catch (e) {
    await drop();
    throw e;
  }
}

// ---------------------------------------------------------------- 2 段階認証で入れなくなった人（P-25）
/** iPhone の形の試験の中で、運営と会社の管理者だけを PC の形で開くための値 */
export const PC_FORM: BrowserContextOptions = {
  viewport: { width: 1440, height: 900 },
  deviceScaleFactor: 1,
  isMobile: false,
  hasTouch: false,
  userAgent: devices["Desktop Safari"].userAgent,
  serviceWorkers: "block",
};
export type Press = (at: Locator) => Promise<void>;
export interface LockedOut {
  name: string;
  email: string;
  memberId: string;
}
/** 2 段階認証を付け、パスワードだけで入る人（同じ会社の 2 人目）。認証アプリもリカバリーコードも、この後は使わない */
export async function lockedOut(me: Newcomer, name: string): Promise<LockedOut> {
  const mate = await teammate(me, name);
  await enableTotpViaApi(mate.token);
  const [u] = await admin<{ id: string; email: string }>(
    'select u.id, u.email from kaname_auth."user" u join members m on m.auth_user_id = u.id where m.id = $1',
    [mate.memberId],
  );
  // 準備の道具が置いた「試験の鍵」を外す（パスワードだけで入る人にする）
  await admin('delete from kaname_auth.passkey where "userId" = $1', [u!.id]);
  return { name, email: u!.email, memberId: mate.memberId };
}

const h1 = (page: Page, name: string): Locator => page.getByRole("heading", { level: 1, name, exact: true });
async function passwordIn(page: Page, email: string, press: Press): Promise<void> {
  await openScreen(page, { path: "/login", h1: "ログイン" });
  await page.getByLabel("メールアドレス", { exact: true }).fill(email);
  await page.getByLabel("パスワード", { exact: true }).fill(PW);
  await press(btn(page, "次へ"));
}
/** 本人：ログインの画面 → 確認のコードも、リカバリーコードも無い → 運営に問い合わせる */
export async function askToRemove(page: Page, p: LockedOut, note: string, press: Press): Promise<void> {
  await passwordIn(page, p.email, press);
  await expect(h1(page, "確認のコード")).toBeVisible();
  await press(btn(page, "リカバリーコードで入る"));
  await expect(h1(page, "リカバリーコードで入る")).toBeVisible();
  await press(btn(page, "リカバリーコードも無い"));
  await expect(h1(page, "運営に問い合わせる")).toBeVisible();
  await page.locator('textarea[name="note"]').fill(note);
  await press(page.locator('[data-act="ask-ops"]'));
  await expect(h1(page, "問い合わせを受け付けました")).toBeVisible();
  await press(btn(page, "ログインの画面に戻る"));
  await expect(h1(page, "ログイン")).toBeVisible();
}

/** 運営：問い合わせを開く → 登録のメールの番号と、会社の管理者への確かめをそろえる → 理由を書いて外す */
export async function removeTwoFactor(
  page: Page,
  box: Mailbox,
  who: LockedOut,
  boss: Newcomer,
  words: { contact: string; reason: string },
): Promise<void> {
  await openScreen(page, { path: "/ops/support", h1: "問い合わせ" });
  await page
    .getByRole("region", { name: "問い合わせの一覧", exact: true })
    .getByRole("listitem")
    .filter({ hasText: boss.company })
    .click();
  const remove = page.getByRole("region", { name: "2 段階認証を外す", exact: true });
  const press = btn(remove, "2 段階認証を外す");
  await remove.locator('textarea[name="reason"]').fill(words.reason);
  await expect(press, "確かめがそろうまで外せない").toHaveAttribute("aria-disabled", "true");

  const code = page.getByRole("region", { name: "登録のメールへ番号を送る", exact: true });
  await btn(code, "番号を送る").click();
  const mail = await box.waitFor(who.email, 1, /本人確認の番号/);
  const number = /番号：\s*(\S+)/.exec(mail.text)?.[1];
  if (!number) throw new Error(`メールに番号が無い（${mail.subject}）`);
  await code.locator('input[name="recovery_code"]').fill(number);
  await btn(code, "確かめる").click();
  await expect(code, "返ってきた番号が合う").toContainText("番号が合った");
  await expect(press, "番号だけでは外せない").toHaveAttribute("aria-disabled", "true");

  const contact = page.getByRole("region", { name: "会社に確かめる", exact: true });
  await kPick(
    page,
    contact.getByRole("combobox", { name: "確かめた相手", exact: true }),
    new RegExp(boss.email.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")),
  );
  await kPick(page, contact.getByRole("combobox", { name: "確かめ方", exact: true }), /電話/);
  await contact.locator('textarea[name="recovery_note"]').fill(words.contact);
  await btn(contact, "確かめた事を残す").click();
  await expect(contact.getByText("確かめた", { exact: true }), "会社への確かめが残る").toBeVisible();

  await expect(press, "2 つそろうと外せる").not.toHaveAttribute("aria-disabled", "true");
  await press.click();
  await passKeyAgain(page);
  await expect(page.getByText("2 段階認証を外しました", { exact: true })).toBeVisible();
  await expect(page.getByText("運営の記録と、会社の記録の両方に残りました", { exact: false })).toBeVisible();
}

/** 本人：メールとパスワードだけで入り、2 段階認証を付け直して、チケットの画面に着く */
export async function comeBack(page: Page, who: LockedOut, press: Press): Promise<void> {
  await passwordIn(page, who.email, press);
  await expect(h1(page, "入り方を 1 つ足してください"), "認証コードを聞かれずに入れる").toBeVisible();
  await press(page.getByRole("button", { name: /2 段階認証を付ける/ }));
  const again = dialogOf(page, "本人か確かめます");
  await again.getByLabel("パスワード", { exact: true }).fill(PW);
  await press(btn(again, "確かめる"));
  const add = dialogOf(page, "2 段階認証を付ける");
  const secret = await add.locator(".k-auth-secret").innerText();
  await press(add.getByLabel("確認のコード 1 けた目", { exact: true }));
  await page.keyboard.type(totp(secret)); // 6 つそろうと自動で送る
  const codes = dialogOf(page, "リカバリーコード");
  await press(btn(codes, "保存したので閉じる"));
  await expectArrived(page, /\/tickets$/, { message: "付け直すと、チケットの画面に着く" });
}

interface HelpRun {
  box: Mailbox;
  /** 会社の管理者（PC の形） */
  boss: { me: Newcomer; page: Page };
  /** 入れなくなった本人の画面（PC か iPhone の形） */
  page: Page;
  press: Press;
  desk: OpsDesk;
}
/** P-25 の筋の全部：本人が問い合わせる → 運営が 2 つの確かめをそろえて外す → 本人が入れる → 会社と運営の記録に残る */
export async function twoFactorHelp({ box, boss, page, press, desk }: HelpRun): Promise<void> {
  const who = await lockedOut(boss.me, `鍵をなくした人 ${uniq()}`);
  const words = { contact: `管理者に電話で確かめた ${uniq()}`, reason: `電話機をなくしたため ${uniq()}` };
  await askToRemove(page, who, "電話機をなくして、認証アプリもリカバリーコードもありません", press);
  await removeTwoFactor(desk.page, box, who, boss.me, words);
  for (const to of [boss.me.email, who.email]) await box.waitFor(to, 1, /2 段階認証を外しました/);

  await comeBack(page, who, press);
  await page.reload();
  await expect(h1(page, "チケット"), "読み直しても入ったまま").toBeVisible();

  await openOpsAudit(desk.page, boss.me.company);
  const row = respRow(desk.page, "運営の記録", boss.me.company, "2 段階認証を外した", words.reason);
  await expect(row, "運営の記録に理由つきで残る").toHaveCount(1);
  await expect(row).toContainText(desk.person.name);
  await companySeesOps(boss.page, desk.person.name, [
    `本人確認の番号が合った（${who.name}）`,
    `2 段階認証を外す前に、会社に確かめた（${who.name}）`,
    `2 段階認証を外した（${who.name}）`,
  ]);
}
