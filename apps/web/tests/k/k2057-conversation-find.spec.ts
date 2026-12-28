// K-2057「会話の星と探す」の画面の試験（実 Chrome）。/ai/talk と /ai/thread の会話の一覧。口は網の手前で差し替える（talk-mock.ts・clone-thread-mock.ts）。
//   行 ID（K2057-UI-0xx）は 11_tickets/K-2057.md の表と 1 対 1。固定の待ちは使わない
import { expect, test, type Page } from "@playwright/test";
import { mockThread, openThread } from "./clone-thread-mock";
import { C1, C2, C3, ROWS, convList, mockTalk, type TalkMock } from "./talk-mock";
import { err, openRoom, overflowX } from "./room-mock";

type Row = Record<string, unknown>;
const items = (p: Page) => convList(p).locator(".k-room-conv");
const starOf = (p: Page, title: string) =>
  convList(p).getByRole("button", { name: `「${title}」に星をつける`, exact: true });
const tool = (p: Page, name: string) => convList(p).getByRole("button", { name, exact: true });
const box = (p: Page) => convList(p).getByRole("searchbox", { name: "会話を探す", exact: true });
const T1 = "来月の営業の段取りを考えたい";
const T2 = "保守更新 3 社の更新案";
const reply = (data: Row[], cursor: string | null = null) => ({
  status: 200,
  body: { data, meta: { limit: 30, cursor } },
});

/** 本物の口と同じに、星と言葉で絞って答える一覧（星は PATCH で変わる） */
function serve(t: TalkMock): Set<string> {
  const on = new Set<string>([C3]);
  const rows = (): Row[] => ROWS().map((r) => ({ ...r, starred: on.has(r.id) }));
  t.on.list = (q) => {
    const word = q["q"];
    const got = rows().filter(
      (r) => (q["starred"] !== "true" || r["starred"]) && (!word || String(r["title"]).includes(word)),
    );
    return reply(word ? got.map((r) => ({ ...r, hit: null })) : got);
  };
  t.on.star = (id, body) => {
    if (body["starred_at"]) on.add(id);
    else on.delete(id);
    return { status: 200, body: { data: { id } } };
  };
  return on;
}
const finds = (t: TalkMock) => t.listQueries.filter((q) => "q" in q).map((q) => q["q"]);

test("K2057-UI-001 星：行の右の星を押すとすぐ付き、口 updateConversation に starred_at（時刻）が 1 回飛ぶ。もう一度で null が飛んで外れる。会話は開かず、一覧の順も動かない", async ({
  page,
}) => {
  const t = await mockTalk(page);
  serve(t);
  await openRoom(page, "/ai/talk");
  await expect(starOf(page, T1)).toHaveAttribute("aria-pressed", "false");
  await expect(starOf(page, "応募文の書き出しを柔らかく")).toHaveAttribute("aria-pressed", "true");
  await starOf(page, T2).click();
  await expect(starOf(page, T2)).toHaveAttribute("aria-pressed", "true");
  await expect.poll(() => t.stars.length).toBe(1);
  expect(t.stars[0]?.id).toBe(C2);
  expect(Object.keys(t.stars[0]!.body)).toEqual(["starred_at"]);
  expect(Number.isNaN(Date.parse(String(t.stars[0]!.body["starred_at"])))).toBe(false);
  await starOf(page, T2).click();
  await expect(starOf(page, T2)).toHaveAttribute("aria-pressed", "false");
  await expect.poll(() => t.stars.at(-1)?.body).toEqual({ starred_at: null });
  await expect(items(page).locator("b")).toHaveText([T1, T2, "応募文の書き出しを柔らかく"]);
  expect(t.reads, "星を押しても会話は開かない").not.toContain(C2);
});

test("K2057-UI-002 星だけ：「星をつけた会話」を押すと starred=true で読んだ会話だけが並ぶ。もう一度で全部に戻る。星だけの間に外すとその行は消える", async ({
  page,
}) => {
  const t = await mockTalk(page);
  serve(t);
  await openRoom(page, "/ai/talk");
  await starOf(page, T1).click();
  await expect.poll(() => t.stars.length).toBe(1);
  await tool(page, "星をつけた会話").click();
  await expect(tool(page, "星をつけた会話")).toHaveAttribute("aria-pressed", "true");
  await expect(items(page).locator("b")).toHaveText([T1, "応募文の書き出しを柔らかく"]);
  await expect.poll(() => t.listQueries.at(-1)).toMatchObject({ starred: "true" });
  await starOf(page, T1).click();
  await expect(items(page)).toHaveCount(1);
  await starOf(page, "応募文の書き出しを柔らかく").click();
  await expect(items(page)).toHaveCount(0);
  await expect(convList(page)).toContainText("星をつけた会話はまだありません。会話の右の星を押すと、ここに集まります");
  await tool(page, "星をつけた会話").click();
  await expect(items(page)).toHaveCount(3);
});

test("K2057-UI-003 二度押しと失敗：答えを待つ間にもう一度押しても口は 1 回。書けなければ星は元に戻り、知らせ「星を付けられませんでした」が出る", async ({
  page,
}) => {
  const t = await mockTalk(page);
  serve(t);
  t.on.star = () => err(500, "INTERNAL");
  await openRoom(page, "/ai/talk");
  const go = t.room.hold();
  await starOf(page, T1).click();
  await expect(starOf(page, T1)).toHaveAttribute("aria-pressed", "true");
  await starOf(page, T1).click();
  await expect.poll(() => t.stars.length).toBe(1);
  go();
  await expect(starOf(page, T1)).toHaveAttribute("aria-pressed", "false");
  await expect(page.locator(".k-toast")).toContainText("星を付けられませんでした");
  expect(t.stars.length).toBe(1);
});

test("K2057-UI-004 探す：欄に続けて打つと、打ち終わった言葉で 1 回だけ口に聞く。当たった会話だけが並び、題と話した中身の当たった字に色が付く。欄を閉じると全部に戻る", async ({
  page,
}) => {
  const t = await mockTalk(page);
  serve(t);
  await openRoom(page, "/ai/talk");
  t.on.list = (q) =>
    q["q"]
      ? reply([
          { ...ROWS()[1]!, starred: false, hit: null },
          { ...ROWS()[2]!, starred: true, hit: "保守の話の前に、書き出しの更新案を 3 つ出しました" },
        ])
      : reply(ROWS());
  await tool(page, "会話を探す").click();
  await expect(tool(page, "会話を探す")).toHaveAttribute("aria-expanded", "true");
  await box(page).pressSequentially("更新案");
  await expect(items(page)).toHaveCount(2);
  await expect(items(page).nth(0).locator("b mark")).toHaveText("更新案");
  await expect(items(page).nth(0).locator(".k-room-conv-hit")).toHaveCount(0);
  await expect(items(page).nth(1).locator(".k-room-conv-hit mark")).toHaveText("更新案");
  await expect.poll(() => finds(t)).toEqual(["更新案"]);
  await items(page).nth(0).click();
  await expect.poll(() => t.reads.at(-1)).toBe(C2);
  await tool(page, "会話を探す").click();
  await expect(box(page)).toHaveCount(0);
  await expect(items(page)).toHaveCount(3);
});

test("K2057-UI-005 0 件と待つ間と失敗：答えを待つ間は「探しています…」で前の一覧を当たりに見せない。当たらなければ「「〇〇」に当たる会話はありません」。読めなければ文と「もう一度読む」が出て、押すと読み直す", async ({
  page,
}) => {
  const t = await mockTalk(page);
  serve(t);
  await openRoom(page, "/ai/talk");
  let open = () => {};
  const gate = new Promise<void>((r) => (open = r));
  await page.route(/\/api\/v1\/conversations\?.*q=/, async (route) => {
    await gate;
    await route.fallback();
  });
  await tool(page, "会話を探す").click();
  await box(page).fill("旅費");
  await expect(convList(page).getByRole("status")).toHaveText("探しています…");
  await expect(items(page)).toHaveCount(0);
  open();
  await expect(convList(page)).toContainText("「旅費」に当たる会話はありません");
  t.on.list = (q) => (q["q"] ? err(503, "E-PAGE-003") : reply(ROWS()));
  await box(page).fill("保守");
  await expect(convList(page).getByRole("alert")).toBeVisible();
  await expect(items(page)).toHaveCount(0);
  t.on.list = (q) => reply(q["q"] ? [{ ...ROWS()[1]!, starred: false, hit: null }] : ROWS());
  await tool(page, "もう一度読む").click();
  await expect(items(page).locator("b")).toHaveText([T2]);
  await expect(convList(page).getByRole("alert")).toHaveCount(0);
});

test("K2057-UI-006 続き：答えに cursor が在る時だけ「続きを見る」が出て、押すとその cursor で読んだ会話が下に足される（星だけの時も同じ）", async ({
  page,
}) => {
  const t = await mockTalk(page);
  t.on.list = (q) => {
    if (q["starred"] !== "true") return reply(ROWS());
    const [a, b, c] = ROWS().map((r) => ({ ...r, starred: true }));
    return q["cursor"] === "next-1" ? reply([c!]) : reply([a!, b!], "next-1");
  };
  await openRoom(page, "/ai/talk");
  await expect(tool(page, "続きを見る")).toHaveCount(0);
  await tool(page, "星をつけた会話").click();
  await expect(items(page)).toHaveCount(2);
  await tool(page, "続きを見る").click();
  await expect(items(page)).toHaveCount(3);
  await expect(tool(page, "続きを見る")).toHaveCount(0);
  await expect.poll(() => t.listQueries.at(-1)).toMatchObject({ starred: "true", cursor: "next-1" });
});

test("K2057-UI-007 スレッドの画面（/ai/thread）でも星と探すが押せて、口には kinds=clone,ticket を付けたまま聞く", async ({
  page,
}) => {
  const m = await mockThread(page);
  serve(m.talk);
  await openThread(page);
  await tool(page, "星をつけた会話").click();
  await expect.poll(() => m.listQueries.at(-1)).toMatchObject({ starred: "true", kinds: "clone,ticket" });
  await tool(page, "星をつけた会話").click();
  await tool(page, "会話を探す").click();
  await box(page).fill("更新案");
  await expect.poll(() => m.listQueries.at(-1)).toMatchObject({ q: "更新案", kinds: "clone,ticket" });
});

test("K2057-UI-008 幅 320・375・430・1440：星の行・探す欄・長い当たりの 1 行を出しても横にはみ出さず、星は 1 行目の会話の右に在る", async ({
  page,
}) => {
  const t = await mockTalk(page);
  const long = "とても長い題の会話で折り返しを確かめるための題abcdefghijklmnopqrstuvwxyz0123456789";
  t.on.list = (q) =>
    reply(
      ROWS().map((r) => ({
        ...r,
        ...(r.id === C1 ? { title: long } : {}),
        starred: true,
        ...(q["q"] ? { hit: `${"ながい".repeat(20)}更新案https://example.test/${"a".repeat(60)}` } : {}),
      })),
    );
  for (const w of [320, 375, 430, 1440]) {
    await openRoom(page, "/ai/talk", w);
    await tool(page, "会話を探す").click();
    await box(page).fill("更新案");
    await expect(items(page).first().locator(".k-room-conv-hit mark")).toHaveText("更新案");
    await expect(async () => {
      expect(await overflowX(page), `幅 ${w}`).toBeLessThanOrEqual(0);
      const row = (await items(page).first().boundingBox())!;
      const st = (await starOf(page, long).boundingBox())!;
      expect(st.x, `幅 ${w}`).toBeGreaterThanOrEqual(row.x + row.width);
      expect(st.x + st.width, `幅 ${w}`).toBeLessThanOrEqual(w);
    }).toPass({ timeout: 10_000 });
  }
});
