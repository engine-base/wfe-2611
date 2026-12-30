// K-2068 の端から端の試験の道具（受け持ち e2e-5・P-34 ファイルを付ける・P-35 CSV で取り込む）。PC の形と iPhone の形が同じ手つきを通る。
//   ログイン・口・DB・置き場への道は本物。答えの差し替えはしない（届く頭の付け足し・この PC の Bridge を隠す・iPhone の http の越え方だけ）。
//   開いたファイルの中身は、画面が受け取った期限つきの住所を、移しも追って読む（4.4MB を超える物は置き場の住所へ送られる）
import { createHash } from "node:crypto";
import { expect, type Browser, type Locator, type Page, type Request } from "@playwright/test";
import { API, PW, admin, hideRealBridge } from "./api";
import { expectArrived } from "./arrive";
import { button, press, type Hand } from "./e2e-1";
import { bodyBox, openCreateFromMenu } from "./f4-flow";
import { ownIp } from "./newcomer";
import { watchPage, type Watch } from "./screen-watch";
import { openHttp } from "./webkit-phone";

export const BASE = "http://127.0.0.1:3124";
const NET = 76;
/** 頁を開く前（と、差し込みを外した後）に付ける手当て。答えは作らない */
export async function prepare(page: Page, phone: boolean, base: string): Promise<void> {
  if (phone) await openHttp(page.context(), base);
  await ownIp(page.context(), NET);
  await hideRealBridge(page);
}

// ---------------------------------------------------------------- 付けるファイル
export interface Sample {
  name: string;
  mimeType: string;
  buffer: Buffer;
}
export const sha = (b: Buffer): string => createHash("sha256").update(b).digest("hex");
/** 字のファイル。size を渡すと、その大きさちょうどにする */
export function textFile(name: string, size?: number): Sample {
  const line = `${name}：税込の合計を先に書き、次に宛名を書く。\n`;
  const one = Buffer.from(line, "utf8");
  const buffer = size === undefined ? one : Buffer.alloc(size, one);
  return { name, mimeType: "text/plain", buffer };
}
/** 1x1 の PNG */
export const pngFile = (name: string): Sample => ({
  name,
  mimeType: "image/png",
  buffer: Buffer.from(
    "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==",
    "base64",
  ),
});

// ---------------------------------------------------------------- 選ぶ・上げ終わる
/** 押す物を押し、出てきた選ぶ窓にファイルを渡す */
export async function choose(h: Hand, trigger: Locator, files: readonly Sample[]): Promise<void> {
  const chooser = h.page.waitForEvent("filechooser");
  await press(h, trigger);
  await (await chooser).setFiles([...files]);
}
/** 「ファイルを置く」の枠（作る面・詳細の本文）から選ぶ */
export const chooseInArea = (h: Hand, files: readonly Sample[]): Promise<void> =>
  choose(h, button(h.page.getByRole("group", { name: "ファイルを置く", exact: true }), "ファイルを選ぶ"), files);
/** 上げ終えた札（途中の「上げるのをやめる」が「外す」に替わる） */
export const settled = (at: Page | Locator, name: string): Promise<void> =>
  expect(button(at, `${name}を外す`), `${name} が上がり終わる`).toBeVisible({ timeout: 60_000 });

export async function openCreate(h: Hand): Promise<void> {
  const { page } = h;
  if (!h.phone) return openCreateFromMenu(page);
  expect((await page.goto("/tickets"))?.status()).toBe(200);
  await press(h, button(page.getByRole("navigation", { name: "下のタブ", exact: true }), "チケットを作る"));
  await expect(page.getByRole("region", { name: "チケットを作る", exact: true })).toBeVisible();
  await expect(bodyBox(page)).toBeVisible();
}

// ---------------------------------------------------------------- 送り先（守りの見出しと、分けて送る道）
/** 画面が話してよい住所：画面と同じ住所と、頁の守りの見出しの connect-src に書いてある住所 */
async function allowedOrigins(page: Page): Promise<ReadonlySet<string>> {
  const csp = (await page.request.get(page.url())).headers()["content-security-policy"] ?? "";
  const line = csp.split(";").find((x) => x.trim().startsWith("connect-src "));
  expect(line, "頁の守りの見出しに connect-src が在る").toBeTruthy();
  const urls = line!
    .trim()
    .split(/\s+/)
    .filter((x) => /^https?:\/\//.test(x));
  return new Set([page.url(), ...urls].map((x) => new URL(x).origin));
}
/** go の間、ブラウザの頼みに何も差し込まずに上げ（別の住所への許可の問い合わせも守りの見出しも本物が効く）、送り先と分け方を見る。
 *  この間に頁を読み込み直さない */
export async function uploadBare(
  page: Page,
  size: number,
  reroute: () => Promise<void>,
  go: () => Promise<void>,
): Promise<void> {
  const allowed = await allowedOrigins(page);
  const calls: Request[] = [];
  const note = (r: Request): void => {
    if (r.resourceType() === "fetch" || r.resourceType() === "xhr" || r.method() === "PUT") calls.push(r);
  };
  await page.unrouteAll();
  await page.context().unrouteAll();
  page.on("request", note);
  try {
    await go();
  } finally {
    page.off("request", note);
    await reroute();
  }
  const outside = calls.map((r) => new URL(r.url())).filter((u) => !allowed.has(u.origin));
  expect(
    outside.map((u) => u.origin + u.pathname),
    "守りの見出しの connect-src に無い住所へ、画面は 1 回も送らない",
  ).toEqual([]);
  const puts = calls.filter((r) => r.method() === "PUT").map((r) => new URL(r.url()));
  expect(new Set(puts.map((u) => u.origin + u.pathname)), "ファイルは Kaname の口へ送る").toEqual(
    new Set([`${new URL(API).origin}/api/uploads/local`]),
  );
  const chunk = Number(puts[0]!.searchParams.get("chunk"));
  expect(chunk, "1 回に送る大きさを口が決めている").toBeGreaterThan(0);
  expect(puts.length, "大きいファイルは分けて送る").toBe(Math.ceil(size / chunk));
}

// ---------------------------------------------------------------- 開く
const FILE_RE = /^\/api\/v1\/attachments\/[^/]+\/file$/;
export interface Opened {
  bytes: Buffer;
  /** 置き場の物の答えの頭 */
  headers: Headers;
  /** 口がくれた期限つきの住所 */
  url: string;
}
/** 画面がその名前のファイルの住所を口からもらうのを待つ（本文の画像も同じ口を読むので、名前で見分ける）。押す・開く前に呼ぶ */
export async function addressOf(page: Page, name: string): Promise<string> {
  let url = "";
  await page.waitForResponse(async (r) => {
    if (r.request().method() !== "GET" || !FILE_RE.test(new URL(r.url()).pathname) || r.status() !== 200) return false;
    const data = ((await r.json().catch(() => ({}))) as { data?: { name?: string; url?: string } }).data;
    if (data?.name !== name || !data.url) return false;
    url = data.url;
    return true;
  });
  return url;
}
/** 期限つきの住所を、移しも追って読む */
export async function readUrl(url: string): Promise<Omit<Opened, "url">> {
  const r = await fetch(url);
  expect(r.status, "期限つきの住所から読める").toBe(200);
  return { bytes: Buffer.from(await r.arrayBuffer()), headers: r.headers };
}
/** 付いた物の名前を押す → 新しい窓がその住所を開く → その住所の中身が、付けた物と同じ */
export async function opensSame(h: Hand, at: Page | Locator, f: Sample): Promise<Opened> {
  const { page } = h;
  const asked: string[] = [];
  const note = (r: Request): void => void asked.push(new URL(r.url()).pathname);
  page.context().on("request", note);
  try {
    const answer = addressOf(page, f.name);
    const popup = page.waitForEvent("popup");
    await press(h, button(at, `${f.name}を開く`));
    const [url, tab] = await Promise.all([answer, popup]);
    await expect.poll(() => asked.includes(new URL(url).pathname), "新しい窓が、その物の住所を開く").toBe(true);
    const got = await readUrl(url);
    if (!tab.isClosed()) await tab.close();
    expect(got.bytes.length, `${f.name} の大きさが同じ`).toBe(f.buffer.length);
    expect(sha(got.bytes), `${f.name} の中身が同じ`).toBe(sha(f.buffer));
    return { ...got, url };
  } finally {
    page.context().off("request", note);
  }
}
/** 本文の画像が見える（描けた画像の幅が 0 でない） */
export async function imageShown(at: Locator, name: string): Promise<void> {
  const img = at.getByRole("img", { name, exact: true }).locator("img");
  await expect
    .poll(
      async () =>
        (await img.count()) === 1 ? img.evaluate((el) => (el as HTMLImageElement).naturalWidth).catch(() => 0) : 0,
      { message: `本文の画像 ${name} が描ける`, timeout: 15_000 },
    )
    .toBeGreaterThan(0);
}

export interface FileRow {
  id: string;
  owner_type: string;
  /** 使えなくなるまでの日数 */
  days: number | null;
}
/** 付けた物の行（名前は試験ごとに 1 つ） */
export async function fileRow(name: string): Promise<FileRow> {
  const rows = await admin<FileRow>(
    `select id, owner_type, round(extract(epoch from upload_expires_at - now()) / 86400)::int as days
       from attachments where name = $1 order by created_at limit 1`,
    [name],
  );
  expect(rows, `${name} の行が在る`).toHaveLength(1);
  return rows[0]!;
}

// ---------------------------------------------------------------- 同じ会社の別の人の画面
export interface Colleague {
  hand: Hand;
  watch: Watch;
  close: () => Promise<void>;
}
/** 2 人目が自分の端末で、ログインの画面から入る（形は 1 人目と同じ） */
export async function colleague(browser: Browser, phone: boolean, base: string, memberId: string): Promise<Colleague> {
  const [u] = await admin<{ email: string }>(
    `select u.email from members m join kaname_auth."user" u on u.id = m.auth_user_id where m.id = $1`,
    [memberId],
  );
  const ctx = await browser.newContext();
  try {
    const page = await ctx.newPage();
    await prepare(page, phone, base);
    const watch = watchPage(page);
    const hand = { page, phone };
    await page.goto("/login");
    await page.getByLabel("メールアドレス", { exact: true }).fill(u!.email);
    await page.getByLabel("パスワード", { exact: true }).fill(PW);
    await press(hand, button(page, "次へ"));
    await expectArrived(page, /\/tickets$/, { message: "2 人目が入る" });
    return { hand, watch, close: () => ctx.close() };
  } catch (e) {
    await ctx.close();
    throw e;
  }
}
