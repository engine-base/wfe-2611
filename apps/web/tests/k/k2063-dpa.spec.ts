// K-2063「運営の開示資料に DPA の雛形（PDF）を置く・差し替える・開く（/ops/disclosure）」と「会社の設定の『DPA の雛形』の行（/settings/company）」の画面の試験（実 Chrome）。
//   運営の口は網の手前で差し替える（ops-mock.ts → ops-disclosure-mock.ts）。置き場への PUT も同じ住所の作り物の道で受ける。
//   会社の設定はログインと外枠が本物・設定の口と /workspace/dpa だけ差し替える（f10-ops-kit.ts）。
//   PDF はここで作る「試験用」と書いた最小の物だけ（契約の文は書かない）。中身が PDF かを見るのは口なので、画面は断りの答えの出し方を見る。
//   行 ID は 11_tickets/K-2063.md の表と 1 対 1
import { expect, test, type Locator, type Page } from "@playwright/test";
import { expectArrived } from "../_lib/arrive";
import { signupViaApi } from "../_lib/api";
import { expectDisabled } from "../_lib/hydrated";
import { openAt } from "./f10-kit";
import { mockOps as mockCompany } from "./f10-ops-kit";
import { local, mockOps, shellOf, signInOps } from "./ops-mock";
import {
  DISC_A,
  DISC_DPA_LIVE,
  DISC_DPA_PLACED,
  DISC_DPA_REPLACED,
  DISC_NOW,
  DISC_NO_DIFF,
  DISC_PATH,
  DISC_READONLY,
  DOWN,
  DPA_FILE_URL,
  DPA_LIVE,
  DPA_TOKEN,
  FORBIDDEN_A,
  NOT_FOUND_A,
  TODAY,
  conflict,
  countDisc,
  hold,
  mockDisclosure,
  type DiscMock,
  type Reply,
} from "./ops-disclosure-mock";

const MOCK = "/dev/mock/v2/v2-ops-disclosure";
const READONLY_NOTE = "「お知らせ」ができる運営の人だけが変えられます";
const PENDING = "この雛形は、まだ会社に出ていません。次に新しい版を出した時に会社に出ます。";
const FAILED = "置けませんでした。もう一度押してください";
const UPLOADING = "PDF を上げています…「やめる」を押すと、置かずに止まります";
const GET = "GET /api/v1/ops/disclosure";
const START = "POST /api/v1/ops/disclosure/dpa/uploads";
const MB = 1024 * 1024;

/** 「試験用」と書いた最小の PDF（bytes を渡すと、その大きさまで空白で埋める） */
const pdf = (name = "試験用.pdf", bytes = 0) => {
  const head = Buffer.from("%PDF-1.4\n% 試験用\n1 0 obj\n<< /Type /Catalog >>\nendobj\n", "utf8");
  const tail = Buffer.from("\ntrailer\n<< /Root 1 0 R >>\n%%EOF\n", "utf8");
  const pad = Buffer.alloc(Math.max(0, bytes - head.length - tail.length), 0x20);
  return { name, mimeType: "application/pdf", buffer: Buffer.concat([head, pad, tail]) };
};
const TEXT_FILE = { name: "試験用.txt", mimeType: "text/plain", buffer: Buffer.from("試験用") };

const ok = (data: unknown): Reply => ({ status: 200, body: { data } });
const invalid = (code: string, detail?: Record<string, unknown>): Reply => ({
  status: 422,
  body: { error: "validation", code, ...(detail ? { detail } : {}) },
});
const btn = (scope: Page | Locator, name: string) => scope.getByRole("button", { name, exact: true });
const dialog = (page: Page, title: string) =>
  page.getByRole("dialog").filter({ has: page.getByRole("heading", { name: title, exact: true }) });
const toast = (page: Page, text: string) => page.locator(".k-toast").filter({ hasText: text });
const overflowX = (page: Page): Promise<number> =>
  page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
const vrow = (page: Page, text: string) =>
  page.getByRole("table", { name: "開示資料の版", exact: true }).getByRole("row").filter({ hasText: text });
/** 雛形を確かめて置く口（上げ先を求める口は同じ道の先なので、終わりまで合わせて数える） */
const placed = (m: DiscMock): number => m.calls.filter((c) => c === "POST /api/v1/ops/disclosure/dpa").length;

async function open(page: Page, baseURL: string | undefined, setup?: (m: DiscMock) => void, width = 1440) {
  await page.clock.setFixedTime(DISC_NOW);
  const ops = await mockOps(page);
  ops.on.shell = () => ({
    status: 200,
    body: { data: shellOf({ operator: { member_id: "0193c5a0-0000-7000-8000-000000020260", caps: ["notice"] } }) },
  });
  const m = await mockDisclosure(page);
  m.on.read = () => ok(DISC_NO_DIFF);
  setup?.(m);
  await signInOps(page, local(baseURL), DISC_PATH, width);
  return m;
}
const choose = (d: Locator, file: { name: string; mimeType: string; buffer: Buffer }) =>
  d.locator('input[type="file"]').setInputFiles(file);
const fillText = async (d: Locator) => {
  await d.getByLabel(/^法務が確かめた日\*?$/).fill("2026-12-25");
  await d.getByLabel(/^確かめた中身\*?$/).fill("試験用に確かめた");
};
/** 小窓を開いて 3 つとも入れる */
async function ready(page: Page, title = "雛形を置く"): Promise<Locator> {
  await btn(page, title).click();
  const d = dialog(page, title);
  await choose(d, pdf());
  await fillText(d);
  return d;
}

test.describe("K-2063 運営が雛形を置く", () => {
  test("K2063-UI-001 置く：3 つ入れるまで押せない・口は 上げ先 → PUT → 置く の順で 1 回ずつ・答えで版と確かめた字とまだ出ていない字が出る・版の下書きが増える・読み直さない", async ({
    page,
    baseURL,
  }) => {
    const m = await open(page, baseURL);
    await btn(page, "雛形を置く").click();
    const d = dialog(page, "雛形を置く");
    await expect(d).toContainText("PDF だけ・20MB まで");
    await expect(d).toContainText("置いただけでは会社に出ません。次に新しい版を出した時に会社に出ます。");
    await expectDisabled(btn(d, "置く"));
    const file = pdf();
    await choose(d, file);
    await expect(d.getByRole("list", { name: "選んだファイル", exact: true })).toContainText("試験用.pdf");
    await expectDisabled(btn(d, "置く"));
    await fillText(d);
    await btn(d, "置く").click();
    await expect(d).toHaveCount(0);
    expect(m.bodies.dpaStart).toEqual([
      { name: "試験用.pdf", content_type: "application/pdf", size: file.buffer.length },
    ]);
    await expect.poll(() => m.puts).toEqual(["PUT application/pdf"]);
    expect(m.bodies.dpaPlace).toEqual([
      { token: DPA_TOKEN, checked_on: "2026-12-25", checked_note: "試験用に確かめた" },
    ]);
    await expect(toast(page, "DPA の雛形の第 1 版を置きました")).toContainText("新しい版を出すと、会社に出ます");
    await expect(page.getByText("2026/12/25 法務確認・試験用に確かめた", { exact: true })).toBeVisible();
    await expect(page.getByText("試験用.pdf（2KB）", { exact: true })).toBeVisible();
    await expect(page.getByText("12/27 12:00・高本 聖斗", { exact: true })).toBeVisible();
    await expect(page.getByText(PENDING, { exact: true })).toBeVisible();
    await expect(page.getByText("締結済み", { exact: true })).toHaveCount(0);
    await expect(vrow(page, "第 8 版")).toContainText("DPA の雛形 第 1 版を追加");
    await expect(btn(page, "雛形を差し替える")).toBeEnabled();
    await expect.poll(() => countDisc(m, `${GET}`)).toBe(1);
  });

  test("K2063-UI-002 差し替える：会社に出ている雛形には「まだ会社に出ていません」が無い・題とボタンは「差し替える」・答えで第 2 版になる", async ({
    page,
    baseURL,
  }) => {
    const m = await open(page, baseURL, (x) => {
      x.on.read = () => ok(DISC_DPA_LIVE);
      x.on.dpaPlace = () => ok(DISC_DPA_REPLACED);
    });
    await expect(page.getByText("試験用の雛形.pdf（1.2MB）", { exact: true })).toBeVisible();
    await expect(page.getByText(PENDING, { exact: true })).toHaveCount(0);
    const d = await ready(page, "雛形を差し替える");
    await btn(d, "差し替える").click();
    await expect(d).toHaveCount(0);
    await expect.poll(() => placed(m)).toBe(1);
    await expect(toast(page, "DPA の雛形の第 2 版を置きました")).toBeVisible();
    await expect(page.getByText("第 2 版", { exact: true })).toBeVisible();
    await expect(page.getByText(PENDING, { exact: true })).toBeVisible();
  });

  test("K2063-UI-003 選んだ時の断り：PDF でない・上限より 1 バイト大きい・空は文が出てファイルが入らず、口を呼ばない。上限ちょうどは入る。今日より後の日は押せない", async ({
    page,
    baseURL,
  }) => {
    const m = await open(page, baseURL, (x) => {
      x.on.read = () => ok({ ...DISC_NO_DIFF, dpa_max_bytes: MB });
    });
    await btn(page, "雛形を置く").click();
    const d = dialog(page, "雛形を置く");
    await fillText(d);
    const list = d.getByRole("list", { name: "選んだファイル", exact: true });
    for (const [file, text] of [
      [TEXT_FILE, "PDF ではありません。PDF のファイルを選んでください"],
      [pdf("試験用.pdf", MB + 1), "大きすぎます。1MB までの PDF を選んでください"],
      [{ ...pdf(), buffer: Buffer.alloc(0) }, "このファイルは中身が空です。別のファイルを選んでください"],
    ] as const) {
      await choose(d, file);
      await expect(d).toContainText(text);
      await expect(list).toHaveCount(0);
      await expectDisabled(btn(d, "置く"));
    }
    await choose(d, pdf("試験用.pdf", MB));
    await expect(list).toContainText("試験用.pdf（1MB）");
    await expect(btn(d, "置く")).toBeEnabled();
    const day = d.getByLabel(/^法務が確かめた日\*?$/);
    await expect(day).toHaveAttribute("max", TODAY);
    await day.fill("2026-12-28");
    await expect(d).toContainText("法務が確かめた日は、今日までの日を入れてください");
    await expectDisabled(btn(d, "置く"));
    expect(countDisc(m, "POST ")).toBe(0);
    expect(m.puts).toEqual([]);
  });

  test("K2063-UI-004 口の断り：E-DISC-008 と E-DISC-009 は文を出してファイルを外す・E-DISC-010 は文を出し、押し直すと上げ直す", async ({
    page,
    baseURL,
  }) => {
    let reply: Reply = invalid("E-DISC-008");
    const m = await open(page, baseURL, (x) => void (x.on.dpaPlace = () => reply));
    const d = await ready(page);
    const list = d.getByRole("list", { name: "選んだファイル", exact: true });
    await btn(d, "置く").click();
    await expect(d).toContainText("PDF のファイルではないか、中身が壊れています。PDF を選び直してください");
    await expect(list).toHaveCount(0);
    await expectDisabled(btn(d, "置く"));
    reply = invalid("E-DISC-009", { max_bytes: 20 * MB });
    await choose(d, pdf());
    await btn(d, "置く").click();
    await expect(d).toContainText("大きすぎます。20MB までの PDF を選んでください");
    await expect(list).toHaveCount(0);
    reply = { status: 409, body: conflict("E-DISC-010") };
    await choose(d, pdf());
    await btn(d, "置く").click();
    await expect(d).toContainText("アップロードをやり直してください。時間がたちすぎたか、ファイルがまだ届いていません");
    await expect(list).toHaveCount(1);
    reply = ok(DISC_DPA_PLACED);
    await btn(d, "置く").click();
    await expect(d).toHaveCount(0);
    await expect.poll(() => [countDisc(m, START), m.puts.length, placed(m)]).toEqual([4, 4, 4]);
  });

  test("K2063-UI-005 途中と二度押し：上げている間は途中の字が出て、もう一度押しても上げ先の口と PUT は 1 回ずつ。「やめる」で閉じると PUT が止まり、置く口は呼ばれない", async ({
    page,
    baseURL,
  }) => {
    const m = await open(page, baseURL, (x) => void (x.onPut = () => hold()));
    const d = await ready(page);
    await btn(d, "置く").click();
    await expect(d.getByRole("status")).toContainText(UPLOADING);
    await expect.poll(() => m.puts.length).toBe(1);
    const go = d.getByRole("button", { name: "置く" });
    await expect(go).toHaveAttribute("aria-busy", "true");
    await go.click({ force: true });
    await go.click({ force: true });
    await expect.poll(() => [countDisc(m, START), m.puts.length]).toEqual([1, 1]);
    const stopped = page.waitForEvent("requestfailed", (r) => r.url().includes("/__k2063_upload/"));
    await btn(d, "やめる").click();
    await stopped;
    await expect(d).toHaveCount(0);
    await expect(btn(page, "雛形を置く")).toBeEnabled();
    expect(placed(m)).toBe(0);
  });

  test("K2063-UI-006 確かめて置いている間：途中の字が替わり「やめる」と Esc では閉じない", async ({
    page,
    baseURL,
  }) => {
    const m = await open(page, baseURL, (x) => void (x.on.dpaPlace = () => hold()));
    const d = await ready(page);
    await btn(d, "置く").click();
    await expect(d.getByRole("status")).toContainText("PDF を確かめて置いています…");
    await expectDisabled(btn(d, "やめる"));
    await page.keyboard.press("Escape");
    await expect(d).toBeVisible();
    await expect.poll(() => placed(m)).toBe(1);
  });

  test("K2063-UI-007 失敗とやり直し：上げ先の口 503・PUT 500・PUT の網切れは文を出して最初から、置く口 503 は同じ印で置く口だけをやり直す", async ({
    page,
    baseURL,
  }) => {
    let start: Reply | null = { status: 503, body: DOWN };
    let put: Reply = { status: 500, body: {} };
    let place: Reply = { status: 503, body: DOWN };
    const m = await open(page, baseURL, (x) => {
      const first = x.on.dpaStart;
      x.on.dpaStart = (req) => start ?? first(req);
      x.onPut = () => put;
      x.on.dpaPlace = () => place;
    });
    const d = await ready(page);
    const seen = () => [countDisc(m, START), m.puts.length, placed(m)];
    const press = async (want: number[]) => {
      await btn(d, "置く").click();
      await expect.poll(seen).toEqual(want);
      await expect(d).toContainText(FAILED);
      await expect(btn(d, "置く")).toBeEnabled();
    };
    await press([1, 0, 0]);
    start = null;
    await press([2, 1, 0]);
    put = "abort";
    await press([3, 2, 0]);
    put = { status: 200, body: {} };
    await press([4, 3, 1]);
    place = ok(DISC_DPA_PLACED);
    await btn(d, "置く").click();
    await expect(d).toHaveCount(0);
    await expect.poll(() => seen()).toEqual([4, 3, 2]);
  });

  test("K2063-UI-008 置く口の答えを受け取れなかった後：押し直して E-DISC-010 なら、小窓を閉じ「置けている見込み」を知らせて読み直す", async ({
    page,
    baseURL,
  }) => {
    let place: Reply = "abort";
    let read: Reply = ok(DISC_NO_DIFF);
    const m = await open(page, baseURL, (x) => {
      x.on.read = () => read;
      x.on.dpaPlace = () => place;
    });
    const d = await ready(page);
    await btn(d, "置く").click();
    await expect(d).toContainText(FAILED);
    place = { status: 409, body: conflict("E-DISC-010") };
    read = ok(DISC_DPA_PLACED);
    await btn(d, "置く").click();
    await expect(d).toHaveCount(0);
    await expect(toast(page, "前に押した分で置けている見込みです")).toBeVisible();
    await expect(page.getByText(PENDING, { exact: true })).toBeVisible();
    await expect.poll(() => countDisc(m, START)).toBe(1);
  });

  test("K2063-UI-009 権限：読むだけの人は「雛形を差し替える」が押せない形で PDF は開ける形・置く途中で外されたら（403）小窓を閉じて読み直す・401 は運営のログインへ", async ({
    page,
    baseURL,
  }) => {
    let read: Reply = ok({ ...DISC_READONLY, dpa: DPA_LIVE });
    let start: Reply = { status: 403, body: FORBIDDEN_A };
    const m = await open(page, baseURL, (x) => {
      x.on.read = () => read;
      x.on.dpaStart = () => start;
    });
    const change = btn(page, "雛形を差し替える");
    await expect(change).toHaveAttribute("aria-disabled", "true");
    await expect(change).toHaveAttribute("title", READONLY_NOTE);
    await change.click({ force: true });
    await expect(page.getByRole("dialog")).toHaveCount(0);
    await expect(btn(page, "PDF を開く")).toBeEnabled();
    read = ok(DISC_A);
    await page.reload();
    let d = await ready(page);
    const before = countDisc(m, GET);
    await btn(d, "置く").click();
    await expect(d).toHaveCount(0);
    await expect(toast(page, READONLY_NOTE)).toBeVisible();
    await expect.poll(() => countDisc(m, GET)).toBe(before + 1);
    start = { status: 401, body: { error: "unauthenticated", code: "UNAUTHENTICATED" } };
    d = await ready(page);
    await btn(d, "置く").click();
    await expectArrived(page, (u) => `${u.pathname}${u.search}` === "/ops/login?next=%2Fops%2Fdisclosure");
  });

  test("K2063-UI-010 PDF を開く：押すと口を 1 回呼び、答えの URL を新しい窓で開く。503 は知らせだけ・404 は知らせて読み直す・http でない URL は開かない", async ({
    page,
    baseURL,
  }) => {
    const m = await open(page, baseURL, (x) => void (x.on.read = () => ok(DISC_DPA_LIVE)));
    await page
      .context()
      .route(DPA_FILE_URL, (r) => r.fulfill({ status: 200, contentType: "text/plain", body: "試験用" }));
    const pop = page.waitForEvent("popup");
    await btn(page, "PDF を開く").click();
    const w = await pop;
    await w.waitForURL(DPA_FILE_URL, { waitUntil: "commit" });
    await w.close();
    await expect.poll(() => countDisc(m, `${GET}/dpa/file`)).toBe(1);
    let popups = 0;
    page.on("popup", () => (popups += 1));
    for (const r of [{ status: 503, body: DOWN }, ok({ url: "javascript:void(0)", expires_at: "" })]) {
      m.on.dpaFile = () => r;
      const n = countDisc(m, `${GET}/dpa/file`);
      await btn(page, "PDF を開く").click();
      await expect.poll(() => countDisc(m, `${GET}/dpa/file`)).toBe(n + 1);
      await expect(toast(page, "PDF を開けませんでした。もう一度押してください").last()).toBeVisible();
    }
    m.on.dpaFile = () => ({ status: 404, body: NOT_FOUND_A });
    m.on.read = () => ok(DISC_NO_DIFF);
    await btn(page, "PDF を開く").click();
    await expect(toast(page, "DPA の雛形が見つかりません")).toBeVisible();
    await expect(btn(page, "雛形を置く")).toBeVisible();
    expect(popups).toBe(0);
  });

  for (const width of [375, 768, 1024, 1440]) {
    test(`K2063-UI-011 幅 ${width}：雛形の欄と置く小窓（長い名前のファイル）が横にはみ出さない`, async ({
      page,
      baseURL,
    }) => {
      const long = `${"試験用".repeat(20)}.pdf`;
      await open(
        page,
        baseURL,
        (x) => void (x.on.read = () => ok({ ...DISC_DPA_LIVE, dpa: { ...DPA_LIVE, file_name: long, live: false } })),
        width,
      );
      await expect(page.getByText(PENDING, { exact: true })).toBeVisible();
      expect(await overflowX(page)).toBeLessThanOrEqual(1);
      await btn(page, "雛形を差し替える").click();
      const d = dialog(page, "雛形を差し替える");
      await choose(d, pdf(long));
      await expect(d.getByRole("list", { name: "選んだファイル", exact: true })).toBeVisible();
      const box = (await d.boundingBox())!;
      expect(box.x).toBeGreaterThanOrEqual(0);
      expect(box.x + box.width).toBeLessThanOrEqual(width);
      expect(await d.evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(1);
      expect(await overflowX(page)).toBeLessThanOrEqual(1);
    });
  }
});

test("K2063-UI-012 下絵の 4 状態：置く小窓・上げている途中・断り・置いた後で未公開の字が出て、置く小窓から置くと第 1 版と「まだ会社に出ていません」が出る", async ({
  page,
}) => {
  await page.route(/127\.0\.0\.1:38617/, (route) => route.fulfill({ status: 404, body: "" }));
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(`${MOCK}?state=dpa-uploading`);
  await expect(dialog(page, "雛形を差し替える").getByRole("status")).toContainText(UPLOADING);
  await page.goto(`${MOCK}?state=dpa-refused`);
  await expect(dialog(page, "雛形を差し替える")).toContainText("PDF ではありません。PDF のファイルを選んでください");
  await page.goto(`${MOCK}?state=dpa-pending`);
  await expect(page.getByText(PENDING, { exact: true })).toBeVisible();
  await page.goto(`${MOCK}?state=dpa-form`);
  const d = dialog(page, "雛形を置く");
  await choose(d, pdf());
  await fillText(d);
  await btn(d, "置く").click();
  await expect(d).toHaveCount(0);
  await expect(page.getByText("第 1 版", { exact: true })).toBeVisible();
  await expect(page.getByText(PENDING, { exact: true })).toBeVisible();
});

test.describe("K-2063 会社の設定の「DPA の雛形」", () => {
  const SETTINGS = "/settings/company";
  const ROW = "DPA の雛形";
  const OPEN = "DPA の雛形の PDF を開く";
  const answer = (over: Record<string, unknown> = {}) => ({
    dpa: {
      version: 2,
      file_name: "試験用.pdf",
      size: 1258291,
      released_at: "2026-12-27T03:00:00Z",
      url: DPA_FILE_URL,
      expires_at: "2026-12-27T03:10:00Z",
      ...over,
    },
  });
  const row = (page: Page) => page.locator(".k-set-row").filter({ hasText: ROW });
  let owner: Awaited<ReturnType<typeof signupViaApi>>;
  test.beforeAll(async () => {
    owner = await signupViaApi("株式会社ENGINE BASE");
  });
  /** 設定の口と、雛形の口を差し替えて開く。返すのは雛形の口が呼ばれた数 */
  async function company(page: Page, reply: () => Exclude<Reply, "abort">, width = 1440): Promise<() => number> {
    let calls = 0;
    await mockCompany(page);
    await page.route(/\/api\/v1\/workspace\/dpa$/, (route) => {
      calls += 1;
      const r = reply();
      return route.fulfill({ status: r.status, contentType: "application/json", body: JSON.stringify(r.body) });
    });
    await openAt(page, owner.token, SETTINGS, width);
    return () => calls;
  }
  const good = (data: unknown) => ({ status: 200, body: { data } });

  test("K2063-UI-013 出ていない時は「まだありません」でボタンが無い。読めない時は「読み込めませんでした」と読み直すボタンで、押すと行が出る", async ({
    page,
  }) => {
    let r = good({ dpa: null }) as { status: number; body: unknown };
    await company(page, () => r);
    await expect(row(page)).toContainText("まだありません");
    await expect(row(page).getByRole("button")).toHaveCount(0);
    r = { status: 503, body: DOWN };
    await page.reload();
    await expect(row(page)).toContainText("読み込めませんでした");
    r = good(answer());
    await btn(row(page), "DPA の雛形を読み直す").click();
    await expect(row(page)).toContainText("第 2 版 ・ 2026/12/27 公開 ・ PDF 1.2MB");
  });

  test("K2063-UI-014 PDF を開く：押すと読み直し、新しい答えの URL を新しい窓で開く（画面の道は変わらない）。読み直しに失敗したら赤い箱を出して開かない", async ({
    page,
  }) => {
    let r = good(answer({ url: "https://files.kaname.example/k2063/old.pdf" })) as { status: number; body: unknown };
    const calls = await company(page, () => r);
    await page
      .context()
      .route(/files\.kaname\.example/, (x) => x.fulfill({ status: 200, contentType: "text/plain", body: "試験用" }));
    await expect(btn(page, OPEN)).toBeVisible();
    const before = calls();
    r = good(answer());
    const pop = page.waitForEvent("popup");
    await btn(page, OPEN).click();
    const w = await pop;
    await w.waitForURL(DPA_FILE_URL, { waitUntil: "commit" });
    await w.close();
    expect(calls()).toBe(before + 1);
    expect(new URL(page.url()).pathname).toBe(SETTINGS);
    let popups = 0;
    page.on("popup", () => (popups += 1));
    r = { status: 503, body: DOWN };
    await btn(page, OPEN).click();
    await expect(page.getByText("DPA の雛形を開けませんでした。もう一度押してください", { exact: true })).toBeVisible();
    expect(popups).toBe(0);
  });

  for (const width of [375, 768, 1024, 1440]) {
    test(`K2063-UI-015 幅 ${width}：「DPA の雛形」の行が見え、横にはみ出さない`, async ({ page }) => {
      await company(page, () => good(answer()), width);
      await expect(btn(page, OPEN)).toBeVisible();
      const box = (await row(page).boundingBox())!;
      expect(box.x).toBeGreaterThanOrEqual(0);
      expect(box.x + box.width).toBeLessThanOrEqual(width);
      expect(await overflowX(page)).toBeLessThanOrEqual(1);
    });
  }
});
