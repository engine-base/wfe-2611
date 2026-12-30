// K-2068 の端から端の試験（並び P-34）：チケットを作る面・やり取り・AI との会話にファイルを付ける流れ。PC の形と iPhone の形が同じ流れを通る。
//   CI で本物が動かせないのは PC の中の AI だけ：CI 用の PC の代わりが仕事を取り、付いた物を本物の口から読み、終わりを返す
import { expect, type Browser, type Locator, type Page } from "@playwright/test";
import { boxOf, attachTo, mineOf } from "./agent-talk";
import { API, admin, api, uniq } from "./api";
import { expectArrived } from "./arrive";
import { dock, showDock } from "./dock";
import { button, press, sameGroupMate, type Hand } from "./e2e-1";
import { aiPc, takeSoon } from "./e2e-1-ai";
import { openTalkAt } from "./e2e-2";
import {
  addressOf,
  chooseInArea,
  choose,
  colleague,
  fileRow,
  imageShown,
  openCreate,
  opensSame,
  pngFile,
  readUrl,
  settled,
  sha,
  textFile,
  type Sample,
} from "./e2e-5";
import {
  answered,
  bodyBox,
  dupCheck,
  dupDialog,
  fillRequired,
  finishBtn,
  makeTicket,
  openTicket,
  readBody,
  startEdit,
  submitCreate,
  submitDuplicate,
  writeBody,
} from "./f4-flow";
import type { Newcomer } from "./newcomer";
import { asPerson, otherGroup, teammate } from "./prep";
import { openSlash, slashItem } from "../k/doc-tools-kit";

const h1 = (page: Page, title: string): Locator => page.getByRole("heading", { level: 1, name: title, exact: true });
const filePath = (id: string): string => `/attachments/${id}/file`;

// ---------------------------------------------------------------- チケットを作る面と本文
/** 本文に「/」の小窓から画像を入れる。iPhone の形は、空の行の頭からそのまま入れる */
async function putImage(h: Hand, shot: Sample, words: string): Promise<void> {
  const { page } = h;
  await writeBody(page, h.phone ? "" : words);
  if (!h.phone) {
    await page.keyboard.press("End");
    await page.keyboard.press("Enter");
  }
  await openSlash(page);
  await choose(h, slashItem(page, "画像"), [shot]);
  await imageShown(bodyBox(page), shot.name);
}
/** 詳細：付けた物が一覧に出て、本文の画像が見える。画像は一覧に並ばない */
async function shownOnDetail(page: Page, doc: Sample, shot: Sample): Promise<void> {
  await expect(button(page, `${doc.name}を開く`)).toBeVisible();
  await expect(button(page, `${shot.name}を開く`), "本文の画像は一覧に並ばない").toHaveCount(0);
  await imageShown(readBody(page), shot.name);
}
/** 詳細の「…」→「複製する」：添付も写り、写した先でも同じ中身が開く */
async function duplicateKeepsFiles(h: Hand, title: string, doc: Sample, shot: Sample): Promise<void> {
  const { page } = h;
  await press(h, button(page, "ほかの操作"));
  await press(h, page.getByRole("menuitem", { name: "複製する", exact: true }));
  await expect(dupDialog(page)).toBeVisible();
  await expect(dupCheck(page, "添付")).toBeChecked();
  const copy = `${title}（写し）`;
  expect((await submitDuplicate(page, copy)).status, "複製の口が受ける").toBe(201);
  await page.reload();
  await expect(h1(page, copy)).toBeVisible();
  await shownOnDetail(page, doc, shot);
  await opensSame(h, page, doc);
}

export async function createFlow(h: Hand, me: Newcomer): Promise<void> {
  const { page } = h;
  const tag = uniq();
  const title = `見積を送る ${tag}`;
  const [doc, wrong, shot] = [
    textFile(`見積書-${tag}.txt`),
    textFile(`間違い-${tag}.txt`),
    pngFile(`画面-${tag}.png`),
  ] as const;
  await openCreate(h);
  await fillRequired(page, me, title);
  await chooseInArea(h, [doc, wrong]);
  for (const f of [doc, wrong]) await settled(page, f.name);
  await press(h, button(page, `${wrong.name}を外す`));
  await expect(button(page, `${wrong.name}を外す`)).toHaveCount(0);
  await putImage(h, shot, "画面は下のとおり");
  const id = await submitCreate(page, title);

  await shownOnDetail(page, doc, shot);
  const address = addressOf(page, shot.name); // 読み直した後の画像は、口がくれた住所から出る
  await page.reload();
  await expect(h1(page, title)).toBeVisible();
  await shownOnDetail(page, doc, shot);
  const drawn = await readUrl(await address);
  expect(sha(drawn.bytes), "本文の画像の中身が同じ").toBe(sha(shot.buffer));
  expect(drawn.headers.get("content-disposition"), "絵はその場で開く").toMatch(/^inline;/);
  await expect(button(page, `${wrong.name}を開く`), "作る前に外した物は付かない").toHaveCount(0);

  const { headers } = await opensSame(h, page, doc);
  const saved = headers.get("content-disposition") ?? "";
  expect(saved, "絵と PDF のほかは、開かずに保存になる").toMatch(/^attachment;/);
  expect(decodeURIComponent(/filename\*=UTF-8''([^;]+)/.exec(saved)?.[1] ?? ""), "元の名前で保存できる").toBe(doc.name);
  expect(headers.get("x-content-type-options"), "種類を読み替えさせない").toBe("nosniff");

  if (!h.phone) {
    await duplicateKeepsFiles(h, title, doc, shot);
    await openTicket(page, id, title);
  }

  // 外す：確かめてから消え、書き終えて読み直しても無い
  const { id: fileId } = await fileRow(doc.name);
  await startEdit(page);
  await press(h, button(page, `${doc.name}を外す`));
  const ask = page.getByRole("alertdialog").or(page.getByRole("dialog")).filter({ hasText: "ファイルを外しますか" });
  await expect(ask).toContainText("外すと元に戻せません");
  const gone = answered(page, "DELETE", /^\/api\/v1\/tickets\/[^/]+\/attachments\/[^/]+$/);
  await press(h, button(ask, "外す"));
  expect((await gone).status(), "外す口が受ける").toBe(200);
  await expect(button(page, `${doc.name}を外す`)).toHaveCount(0);
  await press(h, finishBtn(page));
  await expect(bodyBox(page)).toHaveCount(0);
  await page.reload();
  await expect(h1(page, title)).toBeVisible();
  await imageShown(readBody(page), shot.name);
  await expect(button(page, `${doc.name}を開く`), "読み直しても外れたまま").toHaveCount(0);
  expect((await asPerson(page, me.token, "GET", filePath(fileId))).status, "外した物は、付けた本人も開けない").toBe(
    404,
  );
}

// ---------------------------------------------------------------- やり取り
const GONE = "このファイルはもう開けません。消えたか、見る権限がありません";
const MESSAGE_RE = /^\/api\/v1\/tickets\/[^/]+\/messages$/;
const postWith = (page: Page, text: string): Locator =>
  dock(page).locator("article.k-talk-post").filter({ hasText: text });

export async function messageFlow(h: Hand, me: Newcomer, browser: Browser, base: string): Promise<void> {
  const { page } = h;
  const mate = await sameGroupMate(me, "同じ組 花子");
  const elsewhere = await otherGroup(me, "別の組");
  const outsider = await teammate(me, "別の組 次郎", elsewhere);
  const tag = uniq();
  const title = `資料を渡す ${tag}`;
  const words = `控えを付けます ${tag}`;
  const file = textFile(`控え-${tag}.txt`);
  const id = await makeTicket(page, me, title);
  await openTicket(page, id, title);
  await showDock(page, "talk");
  await choose(h, button(dock(page), "ファイルを添える"), [file]);
  await settled(dock(page), file.name);
  await expect(dock(page)).toContainText("ファイルに添える言葉を書くと書き込めます");
  await dock(page).locator('textarea[name="message_body"]').fill(words);
  const posted = answered(page, "POST", MESSAGE_RE);
  await press(h, button(dock(page), "書き込む"));
  expect((await posted).status(), "書き込む口が受ける").toBe(201);
  await expect(button(postWith(page, words), `${file.name}を開く`)).toBeVisible();
  await expect(button(dock(page), `${file.name}を外す`), "書く欄の札は消える").toHaveCount(0);
  await page.reload();
  await showDock(page, "talk");
  await opensSame(h, postWith(page, words), file);

  // 別のグループの人：チケットもファイルも、在るか無いかも分からない形で断られる
  const { id: fileId } = await fileRow(file.name);
  for (const path of [`/tickets/${id}`, filePath(fileId)])
    expect((await api(`/api/v1${path}`, undefined, outsider.token)).status, `別のグループの人の ${path}`).toBe(404);

  // 同じグループの人：自分の画面で見えて、同じ中身が開く
  const other = await colleague(browser, h.phone, base, mate.memberId);
  try {
    const at = other.hand.page;
    await openTicket(at, id, title);
    await showDock(at, "talk");
    const open = button(postWith(at, words), `${file.name}を開く`);
    await opensSame(other.hand, postWith(at, words), file);
    // 画面を開いたままチケットが別のグループへ移ったら、押しても開かず、窓が閉じて訳が出る。
    //   人をグループから外すと、権限が変わってログインが切れるので、断りの訳までは届かない（守りはセッションの側・G-14）
    await admin("update tickets set scope_id = $2 where id = $1", [id, elsewhere]);
    const popup = at.waitForEvent("popup");
    await press(other.hand, open);
    const tab = await popup;
    await expect(at.getByText(GONE).first()).toBeVisible();
    await expect.poll(() => tab.isClosed(), "開けない時は窓を残さない").toBe(true);
    expect(other.watch.take(), "2 人目の画面の誤りと 5xx が 0").toEqual([]);
  } finally {
    await other.close();
  }
}

// ---------------------------------------------------------------- AI との会話
interface GivenFile {
  id: string;
  name: string;
}
export async function aiFlow(h: Hand, me: Newcomer): Promise<void> {
  const { page } = h;
  const mate = await sameGroupMate(me, "同じ組 三郎");
  const tag = uniq();
  const file = textFile(`請求の元-${tag}.txt`);
  const said = `この資料を読んでください ${tag}`;
  const a = await aiPc(page, me);
  try {
    await a.pc.beat();
    await openTalkAt(h, me, "/ai/talk?new=1", "main");
    const at = page.locator("#k-main");
    await attachTo(at, file);
    const write = boxOf(at, `${me.name}のAI`);
    await write.fill(said);
    if (h.phone) await press(h, button(at, "送る"));
    else await write.press("Enter");
    await expectArrived(page, (u) => Boolean(u.searchParams.get("c")), { message: "送ると新しい会話の道になる" });
    await expect(mineOf(at).last()).toContainText(said);

    // PC に渡った仕事に、同じ中身が付いている
    const job = await takeSoon(a, "話した言葉が自分の PC の仕事になる");
    expect(job.kind).toBe("chat");
    expect(job.prompt, "話した言葉が仕事に入る").toContain(said);
    const given = (job as unknown as { attachments: GivenFile[] }).attachments;
    expect(given.map((x) => x.name)).toEqual([file.name]);
    const r = await fetch(`${API}/api/v1/bridge/files/${given[0]!.id}?job_id=${job.job_id}`, {
      headers: a.pc.headers(),
    });
    expect(r.status, "PC が資料の住所を受け取れる").toBe(200);
    const got = await readUrl(((await r.json()) as { data: { url: string } }).data.url);
    expect(sha(got.bytes), "PC に渡る中身が同じ").toBe(sha(file.buffer));
    const end = await a.w.finish(job.job_id, { state: "done", result: "読みました", agent_session_id: a.session });
    expect(end.status, "終わりの口が受ける").toBe(201);

    await page.reload();
    await expect(mineOf(at).last(), "読み直しても会話に残る").toContainText(said);
    await opensSame(h, mineOf(at).last(), file);
    const { id } = await fileRow(file.name);
    expect((await api(`/api/v1${filePath(id)}`, undefined, mate.token)).status, "会話の物は本人だけ").toBe(404);
  } finally {
    await a.pc.close();
  }
}
