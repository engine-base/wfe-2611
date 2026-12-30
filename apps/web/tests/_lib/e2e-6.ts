// K-2068 の端から端の試験の道具（受け持ち e2e-6・K-2069 で動かした物）。PC の形と iPhone の形が同じ流れを通る。
//   本物のログイン・本物の口・本物の DB。並べるチケットの準備だけ DB に置き、見たい操作は全部画面で押す。固定の待ちは使わない。
//   端末のパスキーだけは試験の側で作った本物の鍵の答えに替える（台の住所が IP で、ブラウザが IP の住所ではパスキーを作らないため。
//   問いを出す口・確かめる口は本物。ログインの側の同じ手当ては _lib/ops-person.ts）
import { createHash, generateKeyPairSync, randomBytes } from "node:crypto";
import { expect, type Browser, type Locator, type Page } from "@playwright/test";
import { admin, hideRealBridge, uniq } from "./api";
import { expectArrived } from "./arrive";
import { button, openView, press, sameGroupMate, scopeIdOf, type Hand } from "./e2e-1";
import { aiPc, takeSoon } from "./e2e-1-ai";
import { dialog, h1, login } from "./e2e-3";
import { DELEGATE_RE, aiBand, answered, execBand, jstDay, makeTicket, openTalk, openTicket } from "./f4-flow";
import { AI, artifactsOf, ticketState } from "./f5-flow";
import { kPick } from "./kselect";
import { ownIp, type Newcomer } from "./newcomer";
import { pressDelegate } from "./prep";
import { watchPage, type Watch } from "./screen-watch";
import { openHttp } from "./webkit-phone";

// ---------------------------------------------------------------- 準備
interface Copy {
  title: string;
  /** 段の言葉（todo・doing）。無ければ元と同じ */
  stage?: string;
  /** 担当者。null は担当者なし */
  assignee: string | null;
  due?: string;
  /** 別のグループに置く */
  scope?: string;
  /** 何分前に更新した形にするか（並びを決める） */
  ago: number;
}
/** 口で作った 1 枚を元に、同じ会社のチケットを並べる（番号は DB の引き金が付ける）。置いた枚数を確かめる */
export async function copies(from: string, rows: Copy[]): Promise<void> {
  const made = await admin<{ id: string }>(
    `insert into tickets (tenant_id, scope_id, number, kind_id, stage_id, title, assignee_member_id, due_on, created_by, updated_at)
     select t.tenant_id, coalesce(r.scope, t.scope_id), 'pending', t.kind_id,
            coalesce((select s.id from ticket_stages s where s.tenant_id = t.tenant_id and s.key = r.stage), t.stage_id),
            r.title, r.assignee, coalesce(r.due, t.due_on), t.created_by, now() - r.ago * interval '1 minute'
       from tickets t, jsonb_to_recordset($2::jsonb) as r(title text, stage text, assignee uuid, due date, scope uuid, ago int)
      where t.id = $1
     returning id`,
    [from, JSON.stringify(rows)],
  );
  expect(made, "並べるチケットの準備").toHaveLength(rows.length);
}
export const listTable = (page: Page): Locator => page.getByRole("table", { name: "チケットの一覧", exact: true });
export const heads = (page: Page): Locator => listTable(page).locator("tr.k-list-section[data-group]");
const rowsOf = (page: Page): Locator => listTable(page).locator("tbody tr[data-ticket]");
/** 表示設定の箱を開く（開いていればそのまま） */
export async function openLook(h: Hand, title: string): Promise<Locator> {
  const box = dialog(h.page, title);
  if (!(await box.isVisible())) await press(h, button(h.page, "表示設定"));
  await expect(box).toBeVisible();
  return box;
}
export async function closeLook(h: Hand, title: string): Promise<void> {
  await h.page.keyboard.press("Escape");
  await expect(dialog(h.page, title)).toHaveCount(0);
}
/** 箱の中の並んだボタンから 1 つ選ぶ */
export async function choose(h: Hand, box: Locator, group: string, name: string): Promise<void> {
  const one = button(box.getByRole("group", { name: group, exact: true }), name);
  await press(h, one);
  await expect(one).toHaveAttribute("aria-pressed", "true");
}

// ---------------------------------------------------------------- パスキー（D-220.1）
interface NewKey {
  id: string;
  attestationObject: string;
  clientDataJSON: string;
}
const sha256 = (b: string): Buffer => createHash("sha256").update(b).digest();
const cborText = (s: string): Buffer => Buffer.concat([Buffer.from([0x60 + s.length]), Buffer.from(s)]);
/** 端末が新しい鍵を作った時の答え（attestation は none・WebAuthn の決まりの並び） */
function newKey(challenge: string, origin: string): NewKey {
  const { publicKey } = generateKeyPairSync("ec", { namedCurve: "prime256v1" });
  const jwk = publicKey.export({ format: "jwk" }) as { x: string; y: string };
  const id = randomBytes(32);
  // COSE_Key { 1: 2 (EC2), 3: -7 (ES256), -1: 1 (P-256), -2: x, -3: y }
  const cose = Buffer.concat([
    Buffer.from([0xa5, 0x01, 0x02, 0x03, 0x26, 0x20, 0x01, 0x21, 0x58, 32]),
    Buffer.from(jwk.x, "base64url"),
    Buffer.from([0x22, 0x58, 32]),
    Buffer.from(jwk.y, "base64url"),
  ]);
  const authData = Buffer.concat([
    sha256(new URL(origin).hostname),
    Buffer.from([0x45, 0, 0, 0, 0]), // 触れた＋本人確認＋新しい鍵つき・回数 0
    Buffer.alloc(16),
    Buffer.from([0, id.length]),
    id,
    cose,
  ]);
  const attestation = Buffer.concat([
    Buffer.from([0xa3]),
    cborText("fmt"),
    cborText("none"),
    cborText("attStmt"),
    Buffer.from([0xa0]),
    cborText("authData"),
    Buffer.from([0x58, authData.length]),
    authData,
  ]);
  const client = JSON.stringify({ type: "webauthn.create", challenge, origin, crossOrigin: false });
  return {
    id: id.toString("base64url"),
    attestationObject: attestation.toString("base64url"),
    clientDataJSON: Buffer.from(client).toString("base64url"),
  };
}
/** この頁の端末を、パスキーを作れる端末にする（次に開く頁から効く） */
async function canMakePasskey(page: Page): Promise<void> {
  await page.exposeFunction("k2068NewPasskey", newKey);
  await page.addInitScript(() => {
    type Make = (challenge: string, origin: string) => Promise<NewKey>;
    const make = (window as unknown as { k2068NewPasskey: Make }).k2068NewPasskey;
    const bytes = (s: string): ArrayBuffer => {
      const raw = atob(s.replace(/-/g, "+").replace(/_/g, "/"));
      return Uint8Array.from(raw, (c) => c.charCodeAt(0)).buffer;
    };
    const create = async (o: { publicKey: { challenge: ArrayBuffer } }): Promise<unknown> => {
      const challenge = btoa(String.fromCharCode(...new Uint8Array(o.publicKey.challenge)))
        .replace(/\+/g, "-")
        .replace(/\//g, "_")
        .replace(/=+$/, "");
      const k = await make(challenge, window.location.origin);
      return {
        id: k.id,
        rawId: bytes(k.id),
        type: "public-key",
        authenticatorAttachment: "platform",
        getClientExtensionResults: () => ({}),
        response: {
          attestationObject: bytes(k.attestationObject),
          clientDataJSON: bytes(k.clientDataJSON),
          getTransports: () => ["internal"],
        },
      };
    };
    if (typeof window.PublicKeyCredential !== "function")
      Object.defineProperty(window, "PublicKeyCredential", { value: function PublicKeyCredential() {} });
    Object.defineProperty(navigator, "credentials", { configurable: true, value: { create } });
  });
}
export async function passkeyFlow(h: Hand, me: Newcomer): Promise<void> {
  const { page } = h;
  const [u] = await admin<{ id: string }>("select auth_user_id::text as id from members where id = $1", [me.memberId]);
  const keys = (): Promise<{ name: string | null }[]> =>
    admin<{ name: string | null }>('select name from kaname_auth.passkey where "userId" = $1', [u!.id]);
  // 準備の道具が置いた「試験の鍵」を外し、まだ付けていない人にする
  await admin('delete from kaname_auth.passkey where "userId" = $1', [u!.id]);
  await canMakePasskey(page);
  expect((await page.goto("/tickets"))?.status()).toBe(200);
  const tasks = page.getByRole("region", { name: "はじめにやること", exact: true });
  const row = tasks.locator('li[data-task="passkey"]');
  const count = tasks.locator(".k-list-side-head .k-list-dim");
  await expect(row).toContainText("パスキーを付ける");
  await expect(count).toHaveText(/^0 ／ \d+$/);
  await press(h, row.getByRole("link", { name: "付ける", exact: true }));
  await expectArrived(page, (to) => to.pathname === "/mfa-setup", { message: "「付ける」で安全の画面に着く" });
  const add = dialog(page, "パスキーを足す");
  const name = `試験の端末 ${uniq()}`;
  await add.getByRole("textbox", { name: /^名前/ }).fill(name);
  await press(h, button(add, "足す"));
  await expectArrived(page, /\/tickets$/, { message: "付け終わるとチケットの画面へ戻る" });
  const done = async (when: string): Promise<void> => {
    await expect(row.locator(".k-list-task-mark"), `${when}：済みの印`).toHaveText("✓");
    await expect(row.getByRole("link"), `${when}：もう付けるは出ない`).toHaveCount(0);
    await expect(count, `${when}：数に入る`).toHaveText(/^1 ／ \d+$/);
  };
  await done("付けた後");
  await page.reload();
  await done("読み直した後");
  expect(await keys()).toEqual([{ name }]);
}

// ---------------------------------------------------------------- 一覧をまとめる（D-220.2）
interface Shown {
  group: string;
  ids: string[];
}
/** 表に出ている見出しと、その下の行（出ている順） */
const shownGroups = (page: Page): Promise<Shown[]> =>
  listTable(page)
    .locator("tbody tr")
    .evaluateAll((all) =>
      all.reduce<{ group: string; ids: string[] }[]>((out, tr) => {
        const group = tr.getAttribute("data-group");
        if (group !== null) return [...out, { group, ids: [] }];
        const id = tr.getAttribute("data-ticket");
        const last = out.at(-1);
        return id && last ? [...out.slice(0, -1), { ...last, ids: [...last.ids, id] }] : out;
      }, []),
    );
const LOOK = "一覧の見え方";
const TOTAL = 60; // 1 回に読む数（50）を超え、まとまりの途中で切れる数

export async function groupFlow(h: Hand, me: Newcomer): Promise<void> {
  const { page } = h;
  const mate = await sameGroupMate(me, "担当 花子");
  const first = await makeTicket(page, me, `並べる仕事 0 ${uniq()}`);
  const who = [null, me.memberId, mate.memberId] as const;
  await copies(
    first,
    Array.from({ length: TOTAL - 1 }, (_, i) => i + 1).map((n) => ({
      title: `並べる仕事 ${n}`,
      stage: n % 2 ? "doing" : "todo",
      assignee: who[n % 3]!,
      ago: n,
    })),
  );
  const scope = await scopeIdOf(me.memberId);
  /** DB から数えた、まとまりごとのチケット */
  const real = async (by: "stage_id" | "assignee_member_id"): Promise<Map<string, string[]>> => {
    const rows = await admin<{ g: string; ids: string[] }>(
      `select coalesce(${by}::text, 'none') as g, array_agg(id::text order by id) as ids from tickets
        where scope_id = $1 and deleted_at is null group by 1`,
      [scope],
    );
    return new Map(rows.map((r) => [r.g, r.ids]));
  };
  /** 続きを最後まで読んでも、見出しは 1 つずつ・行は重ならず・件数と中身が DB と合う */
  const readAll = async (by: "stage_id" | "assignee_member_id", names: string[]): Promise<void> => {
    const early = (await shownGroups(page)).flatMap((g) => g.ids);
    expect(early.length, "1 回目は続きが残る").toBeLessThan(TOTAL);
    const more = button(page.locator(".k-list-more"), "もっと見る");
    await press(h, more);
    await expect(rowsOf(page)).toHaveCount(TOTAL);
    await expect(more).toHaveCount(0);
    await expect(heads(page), "続きを読んでも見出しは増えない").toHaveText(names);
    const all = await shownGroups(page);
    expect(all.flatMap((g) => g.ids).slice(0, early.length), "前の分の並びは変わらない").toEqual(early);
    const want = await real(by);
    expect(all).toHaveLength(want.size);
    for (const g of all) expect([...g.ids].sort(), `まとまり ${g.group} の中身`).toEqual(want.get(g.group));
  };

  await openView(h, "一覧", "all");
  const stages = ["未着手 30 件", "作業中 30 件"];
  await choose(h, await openLook(h, LOOK), "まとめる", "状態");
  await expect(heads(page).first()).toHaveText(stages[0]!);
  await closeLook(h, LOOK);
  await readAll("stage_id", stages);
  await page.reload();
  await expect(heads(page).first(), "読み直しても状態でまとまる").toHaveText(stages[0]!);
  await readAll("stage_id", stages);

  // 60 枚のうち、口で作った 1 枚は本人が担当。担当者なしは最後
  const people = [
    ...[`${me.name} 21 件`, "担当 花子 20 件"].sort((a, b) => (a < b ? -1 : 1)), // 名前の字の順
    "担当者なし 19 件",
  ];
  await choose(h, await openLook(h, LOOK), "まとめる", "担当");
  await expect(heads(page).first()).toHaveText(people[0]!);
  await closeLook(h, LOOK);
  await readAll("assignee_member_id", people);
  await page.reload();
  await expect(heads(page).first(), "読み直しても担当でまとまる").toHaveText(people[0]!);
}

// ---------------------------------------------------------------- グループの既定（D-220.3）
interface Seat extends Hand {
  watch: Watch;
  close: () => Promise<void>;
}
/** 同じ会社の別の人が、自分の端末でログインの画面から入る */
async function seatOf(browser: Browser, phone: boolean, base: string, me: Newcomer, memberId: string): Promise<Seat> {
  const [u] = await admin<{ email: string }>(
    `select u.email from members m join kaname_auth."user" u on u.id = m.auth_user_id where m.id = $1`,
    [memberId],
  );
  const ctx = await browser.newContext();
  if (phone) await openHttp(ctx, base);
  await ownIp(ctx, 76);
  const page = await ctx.newPage();
  await hideRealBridge(page);
  const seat = { page, phone, watch: watchPage(page), close: () => ctx.close() };
  await page.goto("/login");
  await login(page, { ...me, email: u!.email, memberId }, (l) => press(seat, l));
  await expectArrived(page, /\/tickets$/, { message: "同じ会社の別の人が入る" });
  return seat;
}
const DEFAULT = "この見え方をグループの全員の既定にする";
const LIST_VIEW_RE = /^\/api\/v1\/scopes\/[^/]+\/list_view$/;

export async function defaultFlow(h: Hand, me: Newcomer, browser: Browser, base: string): Promise<void> {
  const boss = await sameGroupMate(me, "束ねる 春子");
  const mate = await sameGroupMate(me, "使う 次郎");
  const scope = await scopeIdOf(me.memberId);
  const led = await admin<{ id: string }>(
    "update scope_memberships set role = 'manager' where member_id = $1 and scope_id = $2 and deleted_at is null returning id",
    [boss.memberId, scope],
  );
  expect(led, "そのグループのマネージャーにする").toHaveLength(1);
  // 更新の新しい順は 1・2・3、期限の近い順は 2・3・1。並べ方が効いた事を順で見分ける
  const titles = [`一番 ${uniq()}`, `二番 ${uniq()}`, `三番 ${uniq()}`] as const;
  const first = await makeTicket(h.page, me, titles[0], { dueIn: 9 });
  await copies(first, [
    { title: titles[1], assignee: me.memberId, due: jstDay(2), ago: 1 },
    { title: titles[2], assignee: me.memberId, due: jstDay(5), ago: 2 },
  ]);
  const [byUpdate, byDue] = [
    [titles[0], titles[1], titles[2]],
    [titles[1], titles[2], titles[0]],
  ];
  const path = `/tickets?view=all&scope=${scope}`;
  const inOrder = async (s: Hand, want: string[], why: string): Promise<void> => {
    await expect(rowsOf(s.page)).toHaveCount(want.length);
    for (const [i, t] of want.entries()) await expect(rowsOf(s.page).nth(i), why).toContainText(t);
  };
  const root = (s: Hand): Locator => s.page.locator("html");
  const kindColumn = (box: Locator): Locator => box.getByRole("checkbox", { name: "種別", exact: true });

  let manager: Seat | null = null;
  let user: Seat | null = null;
  try {
    // マネージャー：4 つを選んで既定にする
    manager = await seatOf(browser, h.phone, base, me, boss.memberId);
    expect((await manager.page.goto(path))?.status()).toBe(200);
    await expect(rowsOf(manager.page)).toHaveCount(3);
    const look = await openLook(manager, LOOK);
    await choose(manager, look, "まとめる", "状態");
    await choose(manager, look, "1 行の高さ", "詰める");
    await kPick(manager.page, look.getByRole("combobox", { name: "並べ方", exact: true }), "期限の近い順");
    await kindColumn(look).uncheck();
    await inOrder(manager, byDue, "マネージャーの画面で期限の近い順");
    const all = look.getByRole("switch", { name: DEFAULT, exact: true });
    await expect(all).toHaveAttribute("aria-checked", "false");
    const saved = answered(manager.page, "PUT", LIST_VIEW_RE);
    await press(manager, all);
    expect((await saved).status(), "既定を決める口が受ける").toBe(200);
    await expect(all).toHaveAttribute("aria-checked", "true");

    // 同僚：何も変えずに開くと既定の形。既定を決める事はできない
    user = await seatOf(browser, h.phone, base, me, mate.memberId);
    const mine = user;
    const asDefault = async (when: string): Promise<void> => {
      await expect(heads(mine.page), `${when}：状態でまとまる`).toHaveText(["未着手 3 件"]);
      await expect(root(mine), `${when}：詰めた高さ`).toHaveAttribute("data-list-density", "tight");
      await inOrder(mine, byDue, `${when}：期限の近い順`);
      await expect(listTable(mine.page).getByRole("columnheader", { name: "種別", exact: true })).toHaveCount(0);
    };
    expect((await mine.page.goto(path))?.status()).toBe(200);
    await asDefault("同僚が開く");
    let box = await openLook(mine, LOOK);
    await expect(kindColumn(box), "列も既定のとおり").not.toBeChecked();
    const locked = box.getByRole("switch", { name: DEFAULT, exact: true });
    await expect(locked).toHaveAttribute("aria-disabled", "true");
    await expect(locked).toHaveAttribute("title", "グループの既定にできるのはマネージャーです");

    // 同僚が自分で変えると、自分の物が勝つ
    await choose(mine, box, "まとめる", "なし");
    await choose(mine, box, "1 行の高さ", "ふつう");
    await kPick(mine.page, box.getByRole("combobox", { name: "並べ方", exact: true }), "更新が新しい順");
    await kindColumn(box).check();
    const asOwn = async (when: string): Promise<void> => {
      await inOrder(mine, byUpdate, `${when}：自分の並べ方`);
      await expect(heads(mine.page), `${when}：見出しなし`).toHaveCount(0);
      await expect(root(mine), `${when}：ふつうの高さ`).not.toHaveAttribute("data-list-density", "tight");
    };
    await asOwn("自分で変えた後");
    await mine.page.reload();
    await asOwn("読み直した後");

    // 「はじめに戻す」でグループの既定に戻る
    box = await openLook(mine, LOOK);
    await expect(kindColumn(box), "自分で出した列が残る").toBeChecked();
    await press(mine, button(box, "はじめに戻す"));
    await asDefault("はじめに戻した後");
    await mine.page.reload();
    await asDefault("戻して読み直した後");

    // マネージャーの側も、読み直しても決めたまま
    await manager.page.reload();
    await expect(
      (await openLook(manager, LOOK)).getByRole("switch", { name: DEFAULT, exact: true }),
      "既定が残る",
    ).toHaveAttribute("aria-checked", "true");
    expect(manager.watch.take(), "マネージャーの画面の誤りと 5xx が 0").toEqual([]);
    expect(mine.watch.take(), "同僚の画面の誤りと 5xx が 0").toEqual([]);
  } finally {
    await manager?.close();
    await user?.close();
  }
}

// ---------------------------------------------------------------- 作業中に戻した後の自分で直す（D-220.5）
export async function backEditFlow(h: Hand, me: Newcomer): Promise<void> {
  const { page } = h;
  const title = `見積のたたき台 ${uniq()}`;
  const id = await makeTicket(page, me, title, { specs: ["合計が合っている"] });
  const a = await aiPc(page, me);
  try {
    await openTicket(page, id, title);
    await a.pc.beat();
    const asked = answered(page, "POST", DELEGATE_RE);
    await pressDelegate(page);
    expect((await asked).status(), "任せる口が受ける").toBeLessThan(300);
    const job = await takeSoon(a, "任せると、自分の PC の仕事になる");
    const end = await a.w.finish(job.job_id, { state: "done", result: AI.made, agent_session_id: a.session });
    expect(end).toEqual({ status: 201, outcome: "awaiting_approval" });

    // 差し戻して、自分で直すを選ぶ
    await openTicket(page, id, title);
    await press(h, button(execBand(page), "差し戻す"));
    const back = dialog(page, "差し戻す");
    const why = "送料を足して直します";
    await back.getByRole("textbox", { name: "差し戻す理由", exact: true }).fill(why);
    await back.getByRole("radio", { name: "自分で直す（チケットは作業中に戻ります）", exact: true }).check();
    const returned = answered(page, "POST", /^\/api\/v1\/approvals\/[^/]+\/return$/);
    await press(h, button(back.locator(".k-dialog-actions"), "差し戻す"));
    expect((await returned).status(), "差し戻す口が受ける").toBe(201);
    await expect(back).toHaveCount(0);
    const band = aiBand(page);
    await expect(band).toContainText(`差し戻しました。次は ${me.name} が直します`);
    await expect.poll(async () => (await ticketState(id)).stage, "作業中に戻る").toBe("doing");

    // 帯の「自分で直す」で直す
    await press(h, button(band, "自分で直す"));
    const edit = page.getByRole("region", { name: "成果物を直す", exact: true });
    await expect(edit).toContainText("版 1 をもとに");
    const text = edit.getByRole("textbox", { name: "成果物の字", exact: true });
    await expect(text).toHaveValue(AI.made);
    const fixed = `見積のたたき台：合計 130,000 円（送料を足した） ${uniq()}`;
    await text.fill(fixed);
    const edited = answered(page, "POST", /^\/api\/v1\/tickets\/[^/]+\/artifacts\/edit$/);
    await press(h, button(edit, "直して保存する"));
    expect((await edited).status(), "直す口が受ける").toBe(201);
    await expect(edit).toHaveCount(0);
    const line = `${me.name}が成果物を直しました（版 2）`;
    await expect(band).toContainText(line);

    // 読み直すと、新しい版が成果物の所とやり取りに残る
    await page.reload();
    const result = page.locator('section.k-f4d-result[aria-label="成果物"]');
    await expect(result, "読み直しても直した版が出る").toContainText(fixed);
    await expect(result).not.toContainText(AI.made);
    expect((await artifactsOf(id)).map((v) => v.text)).toEqual([AI.made, fixed]);
    await expect((await openTalk(page)).filter({ hasText: "成果物を直しました（版 2）" })).toHaveCount(1);
  } finally {
    await a.pc.close();
  }
}

// ---------------------------------------------------------------- はじめの設定の途中の人（D-220.6）
export async function setupFlow(h: Hand, me: Newcomer): Promise<void> {
  const { page } = h;
  const atTickets = async (why: string): Promise<void> => {
    await expectArrived(page, /\/tickets$/, { message: why });
    await expect(h1(page, "チケット")).toBeVisible();
  };
  await page.goto("/");
  await atTickets("登録したばかりの人が入口を開くと、チケットの画面に着く");
  // 前の作りで段 1 まで通した人
  await admin("select app.setup_step_done($1, 1::smallint)", [me.memberId]);
  await page.goto("/");
  await atTickets("途中の人が入口を開いても、手順へ送られない");
  expect((await page.goto("/onboard/interview"))?.status(), "手順の画面は開ける").toBe(200);
  await expect(page.getByRole("list", { name: "手順", exact: true })).toBeVisible();
  await expect(page.getByRole("link", { name: "（済）1. PCをつなぐ", exact: true })).toBeVisible();
  await press(h, page.getByRole("link", { name: "チケットの画面へ", exact: true }));
  await atTickets("手順の途中からチケットの画面へ出られる");
  await page.reload();
  await atTickets("読み直してもチケットの画面のまま");
  await expect(button(page, "分身と話して作る"), "そのままチケットを作り始められる").toBeVisible();
}
