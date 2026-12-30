// K-2068 の端から端の試験（並び P-34）：付けられる物の上限と断り。大きい物・断る種類・空・数・上げただけの物・運営のプランで変わる大きさ。
//   上限は決め打ちにしない（口が答えた値を使う）。会社だけの上限とプランは自分の会社にだけ置き、終わりに消す
import { expect, type Browser, type Page } from "@playwright/test";
import { admin, api, uniq } from "./api";
import { expectArrived } from "./arrive";
import type { Bucket } from "./bucket";
import { button, sameGroupMate, type Hand } from "./e2e-1";
import { ownPlan, passKeyAgain, opsDesk, PC_FORM, tenantOf, type OpsDesk } from "./e2e-4";
import { chooseInArea, fileRow, openCreate, opensSame, settled, textFile, uploadBare, type Sample } from "./e2e-5";
import { fillRequired, submitCreate } from "./f4-flow";
import type { Newcomer } from "./newcomer";
import { btn, dialogOf } from "./ops-dpa";
import { asPerson } from "./prep";
import { openScreen } from "./screen-watch";
import { openHttp } from "./webkit-phone";

const MB = 1024 * 1024;
/** 1 回に送れる大きさを超える、5MB と少し */
const BIG = 5 * MB + 321;

interface Rules {
  max_bytes: number;
  max_files: number;
  blocked_extensions: string[];
  unattached_days: number;
}
async function rulesOf(page: Page, me: Newcomer): Promise<Rules> {
  const r = await asPerson(page, me.token, "GET", "/attachments/settings");
  expect(r.status, "上限を答える口").toBe(200);
  return r.data as unknown as Rules;
}
/** 断りの訳が 1 つ出て、札は付かない */
async function refused(h: Hand, f: Sample, why: string, when = "選んだ時"): Promise<void> {
  await chooseInArea(h, [f]);
  await expect(h.page.getByRole("alert").filter({ hasText: why }), when).toBeVisible();
  await expect(button(h.page, `${f.name}を外す`)).toHaveCount(0);
  await expect(button(h.page, `${f.name}を上げるのをやめる`)).toHaveCount(0);
}

// ---------------------------------------------------------------- 大きい物・断る種類・数・上げただけの物
export async function bigFlow(h: Hand, me: Newcomer, bucket: Bucket, reroute: () => Promise<void>): Promise<void> {
  const { page } = h;
  const tenant = await tenantOf(me.memberId);
  const mate = await sameGroupMate(me, "同じ組 四郎");
  const tag = uniq();
  const title = `大きい資料を付ける ${tag}`;
  const rules = await rulesOf(page, me);
  expect(rules.max_bytes, "5MB の物は全体の既定で付けられる").toBeGreaterThan(BIG);
  // 1 回に付けられる数を、自分の会社だけ 2 個にする
  await admin(
    `insert into attachment_settings (tenant_id, max_bytes, ceiling_bytes, max_files, unattached_days, blocked_extensions)
     select $1, max_bytes, ceiling_bytes, 2, unattached_days, blocked_extensions
       from attachment_settings where tenant_id is null`,
    [tenant],
  );
  try {
    expect((await rulesOf(page, me)).max_files).toBe(2);
    await openCreate(h);
    await fillRequired(page, me, title);
    const bad = textFile(`道具-${tag}.${rules.blocked_extensions[0]!.replace(/^\./, "")}`);
    await refused(h, bad, `「${bad.name}」は、安全のため付けられない種類です`);
    const empty = textFile(`空-${tag}.txt`, 0);
    await refused(h, empty, `「${empty.name}」は中身が空です`);

    const big = textFile(`大きい資料-${tag}.txt`, BIG);
    await uploadBare(page, BIG, reroute, async () => {
      await chooseInArea(h, [big]);
      await settled(page, big.name);
    });
    const [kept, over] = [textFile(`控え-${tag}.txt`), textFile(`あふれた-${tag}.txt`)] as const;
    await chooseInArea(h, [kept, over]);
    await settled(page, kept.name);
    const full = page.getByRole("alert").filter({ hasText: "付けられるのは 2 個までです。1 個は付けていません" });
    await expect(full).toBeVisible();
    await expect(button(page, `${over.name}を外す`)).toHaveCount(0);

    // 上げただけの物：本人だけが開けて、決まった日数で消える
    const draft = await fileRow(kept.name);
    expect(draft.owner_type, "作るまでは下書き").toBe("draft");
    expect(draft.days, "残る日数は表の値").toBe(rules.unattached_days);
    const path = `/attachments/${draft.id}/file`;
    expect((await asPerson(page, me.token, "GET", path)).status, "上げた本人は開ける").toBe(200);
    expect((await api(`/api/v1${path}`, undefined, mate.token)).status, "同じグループの人も、まだ開けない").toBe(404);

    await submitCreate(page, title);
    await page.reload();
    const { url } = await opensSame(h, page, big);
    await bucket.expectSignedOnly(url);
    await opensSame(h, page, kept);
    expect((await api(`/api/v1${path}`, undefined, mate.token)).status, "付けた後は同じグループの人も開ける").toBe(200);

    // 付けないまま期限を過ぎた物は、上げた本人も開けない
    const left = textFile(`付けない-${tag}.txt`);
    await openCreate(h);
    await chooseInArea(h, [left]);
    await settled(page, left.name);
    const { id } = await fileRow(left.name);
    await admin("update attachments set upload_expires_at = now() - interval '1 minute' where id = $1", [id]);
    expect((await asPerson(page, me.token, "GET", `/attachments/${id}/file`)).status, "期限を過ぎた物").toBe(404);
  } finally {
    await admin("delete from attachment_settings where tenant_id = $1", [tenant]);
  }
}

// ---------------------------------------------------------------- 運営のプランで大きさの上限を変える
/** 運営の案を出す人が、そのプランの 1 つの大きさを 1 MB にする案を回し、別の人が決める */
async function capByOps(maker: Page, decider: Page, name: string): Promise<void> {
  await openScreen(maker, { path: "/ops/plans", h1: "プラン" });
  await btn(maker.locator(".k-oq-plans .k-op-card").filter({ hasText: name }), "変える案を作る").click();
  await expectArrived(maker, (u) => u.pathname === "/ops/plans/new" && u.searchParams.has("plan"), {
    message: "変える案を作る頁に着く",
  });
  const cell = maker.locator('[data-testid="plan-shape-cell"]');
  await btn(cell, "上限と知らせを変える…").click();
  const shape = dialogOf(maker, "上限と知らせ");
  await shape.locator('[name="file_max_none"]').uncheck();
  await shape.locator('[name="file_max_amount"]').fill("1");
  await btn(shape, "この形にする").click();
  await expect(cell).toContainText("1 つのファイルの大きさ 1 MB");
  await maker.locator('textarea[name="reason"]').fill("置き場の量を抑えるため");
  await btn(maker, "決める人に回す").click();
  await expectArrived(maker, /\/ops\/plans\/proposals\/[^/]+$/, { message: "回した案の頁に着く" });

  await openScreen(decider, { path: new URL(maker.url()).pathname, h1: `${name} v1 → v2 の案` });
  await btn(decider, "決める").click();
  await passKeyAgain(decider);
  await expectArrived(decider, /\/ops\/plans$/, { message: "決めるとプランの一覧に戻る" });
  await expect(decider.getByRole("status").filter({ hasText: "決めました" })).toBeVisible();
}

export async function planFlow(h: Hand, me: Newcomer, browser: Browser, base: string): Promise<void> {
  const { page } = h;
  const tenant = await tenantOf(me.memberId);
  const tag = uniq();
  const name = `ファイルの上限の試験 ${tag}`;
  const file = textFile(`2MB の資料-${tag}.txt`, 2 * MB);
  const small = textFile(`小さい資料-${tag}.txt`);
  const plan = await ownPlan(tenant, name);
  // 案を出す口が受けるプランの鍵の形は英小文字・数字・「_」だけ（製品が作る鍵も同じ形）
  await admin("update plans set key = replace(key, '-', '_') where id = $1", [plan.id]);
  const desks: OpsDesk[] = [];
  const seat = async (who: string, cap: string): Promise<Page> => {
    const desk = await opsDesk(browser, who, {
      caps: [cap],
      ...(h.phone ? { context: PC_FORM, prepare: (p: Page) => openHttp(p.context(), base) } : {}),
    });
    desks.push(desk);
    return desk.page;
  };
  try {
    // 変える前：全体の既定なので付けられる
    await openCreate(h);
    await chooseInArea(h, [file]);
    await settled(page, file.name);

    await capByOps(await seat("上限の案を出す", "plan_propose"), await seat("上限を決める", "plan_decide"), name);

    // 変えた後：会社の側で同じ物が訳つきで断られ、小さい物は付く。開き直しても同じ
    expect((await rulesOf(page, me)).max_bytes, "会社の上限がプランの値になる").toBe(MB);
    for (const when of ["開いた時", "開き直した時"]) {
      await openCreate(h);
      await refused(h, file, `「${file.name}」は大きすぎます（2 MB）。1 つ 1 MB までです`, when);
    }
    await chooseInArea(h, [small]);
    await settled(page, small.name);
    const direct = await asPerson(page, me.token, "POST", "/attachments/uploads", {
      name: file.name,
      size: file.buffer.length,
      mime: file.mimeType,
    });
    expect([direct.status, direct.code], "画面を通さなくても断る").toEqual([422, "E-ATT-001"]);
    for (const d of desks) expect(d.watch.take(), `${d.person.name}：ブラウザの誤りと 5xx が 0`).toEqual([]);
  } finally {
    // 案と版は運営の人を指すので、席を閉じる前に消す。決めた時に自分の会社あてに出たお知らせも消す
    await admin("delete from plan_versions where plan_id = $1", [plan.id]);
    await admin("delete from ops_plan_proposals where plan_id = $1", [plan.id]);
    await plan.drop();
    await admin("update notices set deleted_at = now() where target_tenant_ids = array[$1]::uuid[]", [tenant]);
    for (const d of desks) await d.close();
  }
}
