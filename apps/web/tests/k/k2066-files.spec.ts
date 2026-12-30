// K-2066「ファイルを付ける」の画面の試験：チケットのやり取り・チケットを作る画面・詳細の本文・本文の画像（実 Chrome・口は網の手前で差し替える）。
//   行 ID は 11_tickets/K-2066.md の表と 1 対 1。会話の欄は k2066-files-talk.spec.ts、下見の状態と幅は k2066-files-mock.spec.ts。
//   本物の口まで通す端から端の試験は別（07_qa/decision-e2e.json）。固定の待ちは使わない
import { expect, test, type Page } from "@playwright/test";
import { expectDisabled } from "../_lib/hydrated";
import { expectArrived } from "../_lib/arrive";
import { showDock } from "../_lib/dock";
import { BASE_DOC, TID, bodyServer, finishBtn, mockBodyEdit, startEdit, typeAtEnd } from "./body-edit-mock";
import { bodyBox, draftRow, fillRequired, loaded, mockCreate, openCreate, openDraft, writeBody } from "./create-mock";
import { openSlash, slashItem } from "./doc-tools-kit";
import { btn, choose, file, fileId, give, mockFiles, opensFile, settled, viewOf } from "./files-mock";
import { TAKA_W, THREAD_FULL, box, meta, mockThread, ok, openThread, panel, post, sendBtn } from "./thread-mock";

const MB = 1024 * 1024;
const clip = (page: Page) => () => btn(panel(page), "ファイルを添える").click();
const BIG = "見積書.pdf";

test("K2066-UI-001 やり取り：選ぶと 3MB ずつ上がり、書き込む体に attachment_ids が 1 つ入る。書き込みに付いて出て、読み直しても残り、押すと開く", async ({
  page,
}) => {
  const t = await mockThread(page);
  const f = await mockFiles(page);
  const said = () => post(TAKA_W, "2025-11-01 11:02", "見積書を付けます", { attachments: [viewOf(1, BIG)] } as object);
  t.on.post = () => ({ status: 201, body: { data: said() } });
  await openThread(page);
  await choose(page, clip(page), [file(BIG, 7 * MB)]);
  await settled(panel(page), BIG);
  await expect.poll(() => f.starts[0]).toMatchObject({ name: BIG, size: 7 * MB, mime: "application/octet-stream" });
  await expect
    .poll(() => f.puts.map((p) => /&part=.*$/.exec(p)?.[0]))
    .toEqual(["&part=1&parts=3", "&part=2&parts=3", "&part=3&parts=3"]);
  await expectDisabled(sendBtn(page), "言葉が無いと書き込めない");
  await expect(panel(page)).toContainText("ファイルに添える言葉を書くと書き込めます");
  await box(page).fill("見積書を付けます");
  await sendBtn(page).click();
  await expect.poll(() => t.posts[0]?.body).toMatchObject({ body: "見積書を付けます", attachment_ids: [fileId(1)] });
  await expect(btn(panel(page), `${BIG}を開く`)).toBeVisible();
  await expect(btn(panel(page), `${BIG}を外す`), "書く欄の札は消える").toHaveCount(0);

  t.on.timeline = () => ok([...THREAD_FULL(), said()], { ...meta({ post_count: 4 }) });
  await page.reload();
  await showDock(page, "talk");
  await opensFile(page, btn(panel(page), `${BIG}を開く`), fileId(1));
  await expect.poll(() => f.opens).toEqual([`/api/v1/attachments/${fileId(1)}/file`]);
});

test("K2066-UI-001 やり取り：見る権限が無くなった物は、窓を閉じて訳を知らせる", async ({ page }) => {
  await mockThread(page, {
    items: [post(TAKA_W, "2025-11-01 11:02", "控えです", { attachments: [viewOf(1, BIG)] } as object)],
  });
  const f = await mockFiles(page);
  f.on.open = () => ({ status: 404, body: { error: "not_found", code: "NOT_FOUND" } });
  await openThread(page);
  const popup = page.waitForEvent("popup");
  await btn(panel(page), `${BIG}を開く`).click();
  const tab = await popup;
  await expect(page.getByText("このファイルはもう開けません。消えたか、見る権限がありません")).toBeVisible();
  await expect.poll(() => tab.isClosed()).toBe(true);
});

test("K2066-UI-002 やり取り：上げている間は「やめる」、上げられなければ「もう一度上げる」と「外す」。どれも残っている間は訳が出て書き込めない", async ({
  page,
}) => {
  const t = await mockThread(page);
  const f = await mockFiles(page);
  await openThread(page);
  await box(page).fill("資料です");
  // 途中でやめる
  const go = f.hold();
  await choose(page, clip(page), [file("a.pdf")]);
  await expect(panel(page)).toContainText("ファイルを上げています。終わると書き込めます");
  await expectDisabled(sendBtn(page));
  await btn(panel(page), "a.pdfを上げるのをやめる").click();
  await expect(panel(page).getByRole("list", { name: "付けた資料" })).toHaveCount(0);
  await expect(sendBtn(page)).toBeEnabled();
  go();
  // 失敗 → もう一度
  f.on.put = () => ({ status: 503, body: {} });
  await choose(page, clip(page), [file("b.pdf")]);
  await expect(panel(page)).toContainText("上げられませんでした。もう一度上げてください");
  await expect(panel(page)).toContainText("上げられなかったファイルを外すか、もう一度上げると書き込めます");
  await expectDisabled(sendBtn(page));
  f.on.put = () => ({ status: 200, body: {} });
  await btn(panel(page), "b.pdfをもう一度上げる").click();
  await expect(btn(panel(page), "b.pdfをもう一度上げる")).toHaveCount(0);
  await expect(sendBtn(page)).toBeEnabled();
  // 外すと送らない
  await btn(panel(page), "b.pdfを外す").click();
  await sendBtn(page).click();
  await expect.poll(() => t.posts.length).toBe(1);
  expect(t.posts[0]!.body).not.toHaveProperty("attachment_ids");
  await expect.poll(() => f.dones, { message: "やめた物は上げ終えない" }).toBe(1);
});

test("K2066-UI-003 上限と断り：大きさ・種類・空・数・合計の量を、口の決まりの値で断って訳を出す。口の断りは「もう一度」を出さない", async ({
  page,
}) => {
  await mockThread(page);
  const f = await mockFiles(page);
  f.rules = { ...f.rules, max_bytes: MB, max_files: 2 };
  await openThread(page);
  const side = panel(page);
  await choose(page, clip(page), [file("動画.mp4", 2 * MB), file("設定.exe"), file("空.txt", 0)]);
  await expect(side).toContainText("「動画.mp4」は大きすぎます（2 MB）。1 つ 1 MB までです");
  await expect(side).toContainText("「設定.exe」は、安全のため付けられない種類です");
  await expect(side).toContainText("「空.txt」は中身が空です");
  expect(f.starts).toHaveLength(0);

  await choose(page, clip(page), [file("1.pdf"), file("2.pdf"), file("3.pdf")]);
  await expect(side).toContainText("付けられるのは 2 個までです。1 個は付けていません");
  await expect(side.getByRole("list", { name: "付けた資料" }).getByRole("listitem")).toHaveCount(2);
  for (const n of ["1.pdf", "2.pdf"]) await btn(side, `${n}を外す`).click();

  // 会社の残りは、選ぶたびに読み直した値を使う
  f.rules = { ...f.rules, total_bytes_limit: 2000, total_bytes_used: 800 };
  await choose(page, clip(page), [file("4.pdf"), file("5.pdf")]);
  await expect(side).toContainText("「5.pdf」は付けられません。会社で使えるファイルの合計の量に届いています");
  await settled(side, "4.pdf");
  await btn(side, "4.pdfを外す").click();

  f.on.start = () => ({
    status: 409,
    body: { error: "conflict", code: "X", message: "合計の量を超えました（口の訳）" },
  });
  await choose(page, clip(page), [file("6.pdf")]);
  await expect(side).toContainText("合計の量を超えました（口の訳）");
  await expect(btn(side, "6.pdfをもう一度上げる")).toHaveCount(0);
  await expect(btn(side, "6.pdfを外す")).toBeVisible();
});

test("K2066-UI-004 チケットを作る画面：選ぶ・落とす・貼り付ける、のどれでも付き、作る口に 3 つの id が届く", async ({
  page,
}) => {
  const m = await mockCreate(page);
  await mockFiles(page);
  await openCreate(page);
  await loaded(page);
  await fillRequired(page);
  const area = page.getByRole("group", { name: "ファイルを置く" });
  await choose(page, () => btn(area, "ファイルを選ぶ").click(), [file("選ぶ.pdf")]);
  await settled(page, "選ぶ.pdf");
  await give(area, "drop", ["落とす.pdf"]);
  await settled(page, "落とす.pdf");
  await give(area, "paste", ["貼る.pdf"]);
  await settled(page, "貼る.pdf");
  await btn(page, "作る").click();
  await expectArrived(page, /\/tickets\/[0-9a-f-]+$/);
  await expect.poll(() => m.creates.length).toBe(1);
  await expect.poll(() => m.creates[0]?.["attachment_ids"]).toEqual([fileId(1), fileId(2), fileId(3)]);
});

test("K2066-UI-004 チケットを作る画面：上げている間に「作る」を押すと、作らずに訳を出す。終わると訳が消えて作れる", async ({
  page,
}) => {
  const m = await mockCreate(page);
  const f = await mockFiles(page);
  await openCreate(page);
  await loaded(page);
  await fillRequired(page);
  const go = f.hold();
  const area = page.getByRole("group", { name: "ファイルを置く" });
  await choose(page, () => btn(area, "ファイルを選ぶ").click(), [file("a.pdf")]);
  await expect(btn(page, "a.pdfを上げるのをやめる")).toBeVisible();
  await btn(page, "作る").click();
  const why = page.getByText("ファイルを上げています。終わると続けられます");
  await expect(why).toBeVisible();
  expect(m.creates).toHaveLength(0);
  go();
  await settled(page, "a.pdf");
  await expect(why).toHaveCount(0);
  await btn(page, "作る").click();
  await expect.poll(() => m.creates[0]?.["attachment_ids"]).toEqual([fileId(1)]);
});

test("K2066-UI-004 下書き：上げ終えたファイルは下書きから開いても並び、そのまま作ると付く", async ({ page }) => {
  const id = "0193c5a0-0000-7000-8000-00000000d466";
  const kept = { id: fileId(9), name: "前に付けた.pdf", size: 1200 };
  const m = await mockCreate(page, { drafts: [draftRow(id, { title: "下書き", files: [kept] })] });
  const f = await mockFiles(page);
  await openDraft(page, id);
  await settled(page, kept.name);
  await fillRequired(page);
  await btn(page, "作る").click();
  await expect.poll(() => m.creates[0]?.["attachment_ids"]).toEqual([kept.id]);
  expect(f.starts, "上げ直さない").toHaveLength(0);
});

test("K2066-UI-005 本文の画像：「/」の小窓の「画像」を選ぶと、上がった画像が本文に入り、作る口の本文と attachment_ids の両方に同じ id が入る。画像でない物は断る", async ({
  page,
}) => {
  const m = await mockCreate(page);
  await mockFiles(page);
  await openCreate(page);
  await loaded(page);
  await fillRequired(page);
  await writeBody(page, "画面は下のとおり");
  await page.keyboard.press("End");
  await page.keyboard.press("Enter");
  await openSlash(page);
  await choose(page, () => slashItem(page, "画像").click(), [file("画面.png")]);
  const figure = bodyBox(page).getByRole("img", { name: "画面.png", exact: true });
  await expect(figure.locator("img")).toBeVisible();
  await give(bodyBox(page), "paste", ["表.xlsx"]);
  await expect(page.getByText(/^本文の中に置けるのは画像/)).toBeVisible();
  await btn(page, "作る").click();
  await expect.poll(() => m.creates[0]?.["attachment_ids"]).toEqual([fileId(1)]);
  await expect.poll(() => JSON.stringify(m.creates[0])).toContain(`"attachment_id":"${fileId(1)}"`);
});

/** 本文を保存する口の体（道具の calls は attachment_ids を持たない） */
function savedBodies(page: Page): Record<string, unknown>[] {
  const list: Record<string, unknown>[] = [];
  page.on("request", (r) => {
    if (r.method() === "PATCH" && r.url().endsWith(`/tickets/${TID}/body`))
      list.push(r.postDataJSON() as Record<string, unknown>);
  });
  return list;
}

test("K2066-UI-006 詳細の本文：付いた物は一覧に出て開ける。字を変えずにファイルだけを足しても書き終えると送り、読み直しても残る", async ({
  page,
}) => {
  const server = bodyServer();
  const m = await mockBodyEdit(page, server);
  const files = [viewOf(8, "前から.pdf")];
  Object.assign(m.a, { attachments: files });
  const f = await mockFiles(page);
  const sent = savedBodies(page);
  await startEdit(page);
  const area = page.getByRole("group", { name: "ファイルを置く" });
  await choose(page, () => btn(area, "ファイルを選ぶ").click(), [file("足す.pdf")]);
  await settled(page, "足す.pdf");
  Object.assign(m.a, { attachments: [...files, viewOf(1, "足す.pdf")] });
  await finishBtn(page).click();
  await expect.poll(() => sent.length).toBe(1);
  expect(sent[0]).toMatchObject({ version: 3, doc: BASE_DOC, attachment_ids: [fileId(1)] });
  await expect(finishBtn(page)).toHaveCount(0);
  await expect(btn(page, "足す.pdfを開く")).toBeVisible();
  await page.reload();
  await expect(btn(page, "足す.pdfを開く")).toBeVisible();
  await expect(btn(page, "足す.pdfを外す"), "読む形では外せない").toHaveCount(0);
  await opensFile(page, btn(page, "前から.pdfを開く"), fileId(8));
  await expect.poll(() => f.opens).toEqual([`/api/v1/attachments/${fileId(8)}/file`]);
});

test("K2066-UI-006 詳細の本文：外すは確かめてから 1 回だけ呼び、一覧から消える。やめるでは呼ばない。外せない時は残って知らせる", async ({
  page,
}) => {
  const m = await mockBodyEdit(page, bodyServer());
  Object.assign(m.a, { attachments: [viewOf(8, "前から.pdf")] });
  const f = await mockFiles(page);
  await startEdit(page);
  const ask = page.getByRole("alertdialog").or(page.getByRole("dialog")).filter({ hasText: "ファイルを外しますか" });
  await btn(page, "前から.pdfを外す").click();
  await expect(ask).toContainText("外すと元に戻せません");
  await page.keyboard.press("Escape");
  await expect(ask).toHaveCount(0);
  expect(f.removes).toEqual([]);

  f.on.remove = () => ({ status: 503, body: { error: "error", code: "X" } });
  await btn(page, "前から.pdfを外す").click();
  await btn(ask, "外す").click();
  await expect.poll(() => f.removes.length).toBe(1);
  await expect(ask).toHaveCount(0);
  await expect(btn(page, "前から.pdfを外す")).toBeVisible();

  f.on.remove = () => {
    Object.assign(m.a, { attachments: [] });
    return { status: 200, body: { data: { id: fileId(8) } } };
  };
  await btn(page, "前から.pdfを外す").click();
  await btn(ask, "外す").click();
  await expect(btn(page, "前から.pdfを外す")).toHaveCount(0);
  await expect.poll(() => f.removes).toEqual(Array(2).fill(`/api/v1/tickets/${TID}/attachments/${fileId(8)}`));
});

test("K2066-UI-006 詳細の本文：上げている間に「書き終える」を押すと、送らずに訳を出し、書いた字は残る", async ({
  page,
}) => {
  await mockBodyEdit(page, bodyServer());
  const f = await mockFiles(page);
  const sent = savedBodies(page);
  await startEdit(page);
  await typeAtEnd(page, "足した字");
  const go = f.hold();
  const area = page.getByRole("group", { name: "ファイルを置く" });
  await choose(page, () => btn(area, "ファイルを選ぶ").click(), [file("a.pdf")]);
  await expect(btn(page, "a.pdfを上げるのをやめる")).toBeVisible();
  await finishBtn(page).click();
  const why = page.getByText("ファイルを上げています。終わると書き終えられます");
  await expect(why).toBeVisible();
  expect(sent).toHaveLength(0);
  go();
  await settled(page, "a.pdf");
  await expect(why).toHaveCount(0);
  await finishBtn(page).click();
  await expect.poll(() => sent[0]?.["attachment_ids"]).toEqual([fileId(1)]);
  expect(JSON.stringify(sent[0])).toContain("足した字");
});

test("K2066-UI-007 閲覧だけ：完了したチケットの本文は、付いたファイルを開けるが、直す・外す・置く枠は出ない", async ({
  page,
}) => {
  const m = await mockBodyEdit(page, bodyServer());
  Object.assign(m.a, {
    attachments: [viewOf(8, "前から.pdf")],
    completed: { at: "2026-11-21T00:00:00Z", by: "高本" },
  });
  await mockFiles(page);
  await page.goto(`/tickets/${TID}`);
  await expect(btn(page, "前から.pdfを開く")).toBeVisible();
  await expect(btn(page, "本文を直す")).toHaveCount(0);
  await expect(btn(page, "前から.pdfを外す")).toHaveCount(0);
  await expect(page.getByRole("group", { name: "ファイルを置く" })).toHaveCount(0);
  await opensFile(page, btn(page, "前から.pdfを開く"), fileId(8));
});
