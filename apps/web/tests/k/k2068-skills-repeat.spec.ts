// K-2068（並び P-15）：運営が配ったスキルを自分の AI で使い、チケットに使うスキルとくり返しを付け、時刻を過ぎた回のチケットが 1 つだけ出来るまで（PC の Chromium）。
//   配ったスキルの行と「時刻を過ぎた」形だけを DB に置く（運営の配る操作は運営の側の試験が持つ・時計は進められない）。回を作るのは本物の口。
//   行は 11_tickets/K-2068.md
import { expect, test, type Locator, type Page } from "@playwright/test";
import { admin, hideRealBridge, uniq } from "../_lib/api";
import { h1, toast } from "../_lib/e2e-3";
import { makeTicket } from "../_lib/f4-flow";
import { kPick } from "../_lib/kselect";
import { Mailbox } from "../_lib/mailbox";
import { newcomer, ownIp } from "../_lib/newcomer";
import { pairedPc } from "../_lib/prep";
import { watchPage } from "../_lib/screen-watch";

test.use({ viewport: { width: 1440, height: 900 } });
test.describe.configure({ timeout: 180_000 });
const box = new Mailbox();
test.beforeAll(() => box.open());
test.afterAll(() => box.close());

/** 運営が配ったスキルを 1 つ、この会社に配った形で置く。返すのは配った物の id */
async function dealSkill(memberId: string, name: string): Promise<string> {
  const [d] = await admin<{ id: string }>(
    `insert into distributions (tenant_id, kind_id, key, name, current_version, is_locked)
     values (app.ops_tenant_id(), 'skill', $1, $2, 1, false) returning id`,
    [`k2068-${uniq()}`, name],
  );
  await admin(
    `insert into distribution_versions (distribution_id, version, snapshot, released_at, change_reason)
     values ($1, 1, $2, now(), 'K-2068 の試験')`,
    [d!.id, JSON.stringify({ summary: "新着を読んで台帳に入れる", does: "新着を読んで台帳に入れる", out: "none" })],
  );
  await admin(
    `insert into tenant_distributions (tenant_id, distribution_id, version_in_use, enabled)
     select tenant_id, $2, 1, true from members where id = $1`,
    [memberId, d!.id],
  );
  return d!.id;
}
const row = (page: Page, key: string): Locator => page.locator(`.k-prop-row[data-prop="${key}"]`);
const runsOf = (ticketId: string) =>
  admin<{ run_ticket_id: string | null; state: string }>(
    "select run_ticket_id, state from app.ticket_repeat_runs where ticket_id = $1",
    [ticketId],
  );

test("K2068-UI-309 スキルとくり返し：配られたスキルを使うにして、チケットに使うスキルとくり返しを付ける。時刻を過ぎると回のチケットが 1 つだけ出来て、読み直しても残る", async ({
  page,
}) => {
  await ownIp(page.context(), 73);
  await hideRealBridge(page);
  const me = await newcomer(page, box, "くり返し");
  const watch = watchPage(page);
  const skill = `台帳に入れる ${uniq()}`;
  const title = `新着の確かめ ${uniq()}`;
  const distribution = await dealSkill(me.memberId, skill);
  const pc = await pairedPc(page, me.token, "試験の PC");
  try {
    // 自分の AI で使うにする
    await page.goto("/ai/skills");
    await expect(h1(page, "スキル")).toBeVisible();
    const list = page.getByRole("table", { name: "運営が配っているスキル" });
    const line = list.getByRole("row").filter({ hasText: skill });
    await line.locator("a.k-list-link").click();
    const use = page.getByRole("switch", { name: new RegExp(`^${skill} を.+のAIで使う`) });
    await expect(use).toHaveAttribute("aria-checked", "false");
    await use.click();
    await expect(toast(page, `「${skill}」を`)).toBeVisible();
    await expect(use).toHaveAttribute("aria-checked", "true");
    await page.reload();
    await expect(line, "読み直しても使っている").toContainText("使っている");

    // チケットに、使うスキルとくり返しを付ける
    const ticket = await makeTicket(page, me, title);
    await page.goto(`/tickets/${ticket}/repeat`);
    const runs = page.getByRole("region", { name: "これまで動いた回", exact: true });
    await expect(runs).toContainText("まだ動いた回はありません。");
    const picked = row(page, "skill").getByRole("combobox");
    await kPick(page, picked, skill);
    await expect
      .poll(() =>
        admin("select 1 from app.ticket_skills where ticket_id = $1 and distribution_id = $2", [ticket, distribution]),
      )
      .toHaveLength(1);
    const repeat = page.getByRole("switch", { name: /^このチケットをくり返す/ });
    await repeat.click();
    await expect(row(page, "repeat-acts"), "決めが保存されて、止める・やめるが出る").toBeVisible();
    await expect
      .poll(() => admin("select 1 from app.ticket_repeat_rules where ticket_id = $1 and enabled", [ticket]))
      .toHaveLength(1);
    await page.reload();
    await expect(repeat, "くり返しが残る").toHaveAttribute("aria-checked", "true");
    await expect(picked, "使うスキルが残る").toContainText(skill);

    // 時刻を過ぎた形にする → 読む口が回のチケットを作る
    await admin(
      "update app.ticket_repeat_rules set next_run_at = now() - interval '1 minute' where ticket_id = $1 and enabled",
      [ticket],
    );
    const links = runs.getByRole("listitem").getByRole("link");
    await expect(async () => {
      await page.reload();
      await expect(links).toHaveCount(1, { timeout: 5_000 });
    }, "動いた回が 1 つ出る").toPass({ timeout: 30_000 });
    const made = await runsOf(ticket);
    expect(made, "回は 1 つだけ").toHaveLength(1);
    expect(made[0]!.state, "自分の AI に任せられた").toBe("started");
    const run = made[0]!.run_ticket_id!;
    await expect(links).toHaveAttribute("href", `/tickets/${run}`);

    // もう一度読み直しても増えない。回のチケットは元を指し、使うスキルも写っている
    await page.reload();
    await expect(links).toHaveCount(1);
    expect(await runsOf(ticket)).toHaveLength(1);
    await page.goto(`/tickets/${run}/repeat`);
    await expect(row(page, "repeat-origin").getByRole("link")).toHaveAttribute("href", `/tickets/${ticket}`);
    await expect(row(page, "repeat-origin")).toContainText(title);
    await expect(picked).toContainText(skill);
    const [copy] = await admin<{ title: string }>("select title from tickets where id = $1", [run]);
    expect(copy!.title).toMatch(new RegExp(`^${title}（\\d{1,2}/\\d{1,2} の回）$`));
  } finally {
    await pc.close();
    await admin("update tenant_distributions set deleted_at = now() where distribution_id = $1", [distribution]);
    await admin("update distributions set deleted_at = now() where id = $1", [distribution]);
  }
  expect(watch.take(), "ブラウザの誤りと 5xx が 0").toEqual([]);
});
