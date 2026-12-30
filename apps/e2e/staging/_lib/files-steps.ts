// 統合テスト（staging）のファイルと CSV の 1 歩（K-2068）：ファイルを添えて書き込む・開いて中身を比べる・本文に画像を入れる・本文にファイルを付ける／外す・CSV で取り込む・片づけ。
//   操作と選び方は CI の側（apps/web/tests/_lib の e2e-5.ts・e2e-5-files.ts・e2e-5-csv.ts）と同じ。写しを置いた訳は steps.ts と同じ
//   （あちらは DB・手元の受け箱を前提にする。staging では DB を読まない）。字が画面と合っているかは scripts/ci/k2068_staging_spec_test.py が照らす。
//   環境の値は読まない。口がくれた期限つきの住所は、試験の中だけで使い、落ちた文に出さない
import { createHash } from "node:crypto";
import { expect, type Locator, type Page, type Request, type Response } from "@playwright/test";
import { dock, dockTabs, dockTrigger } from "./dock-steps";
import { API } from "./site";
import { ANSWER_MS, answerOf, readAs } from "./steps";

/** 押す手：スマホの形は指 */
export interface Hand {
  page: Page;
  phone: boolean;
}
export const press = (h: Hand, l: Locator): Promise<void> => (h.phone ? l.tap() : l.click());
export const button = (at: Page | Locator, name: string): Locator => at.getByRole("button", { name, exact: true });
const pathname = (url: string): string => new URL(url).pathname;
/** 押して、その口の答えを返す（待ちは押す前に張る） */
async function pressed(h: Hand, l: Locator, method: string, re: RegExp, what: string): Promise<Response> {
  const [answer] = await Promise.all([answerOf(h.page, method, re, what), press(h, l)]);
  return answer;
}

// ---------------------------------------------------------------- 付けるファイル
export interface Sample {
  name: string;
  mimeType: string;
  buffer: Buffer;
}
/** 口の答えに載る上限（4.4MB・packages/storage の INLINE_MAX_BYTES）を少し超える大きさ */
export const OVER_INLINE = 4_400_000 + 4_321;
const UP_MS = 90_000;
const sha = (b: Buffer): string => createHash("sha256").update(b).digest("hex");
export function textFile(name: string, size?: number): Sample {
  const line = Buffer.from(`${name}：税込の合計を先に書き、次に宛名を書く。\n`, "utf8");
  return { name, mimeType: "text/plain", buffer: size === undefined ? line : Buffer.alloc(size, line) };
}
const PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==",
  "base64",
);
/** 1x1 の PNG。size を渡すと、絵の終わりの後ろを埋めてその大きさにする（ブラウザは絵の終わりまでを描く） */
export const pngFile = (name: string, size = PNG.length): Sample => ({
  name,
  mimeType: "image/png",
  buffer: Buffer.concat([PNG, Buffer.alloc(size - PNG.length)]),
});

/** 押す物を押し、出てきた選ぶ窓にファイルを渡す */
async function choose(h: Hand, trigger: Locator, f: Sample): Promise<void> {
  const [chooser] = await Promise.all([h.page.waitForEvent("filechooser", { timeout: ANSWER_MS }), press(h, trigger)]);
  await chooser.setFiles([f]);
}
/** 上げ終えた札（途中の「上げるのをやめる」が「外す」に替わる） */
const settled = (at: Page | Locator, name: string): Promise<void> =>
  expect(button(at, `${name}を外す`), "ファイルが上がり終わる").toBeVisible({ timeout: UP_MS });

// ---------------------------------------------------------------- 開く
const FILE_RE = /^\/api\/v1\/attachments\/([^/]+)\/file$/;
export interface Opened {
  id: string;
  /** 口がくれた期限つきの住所 */
  url: string;
}
/** 名前を押す → 新しい窓がその住所を開く → その住所の中身（置き場への移しも追う）が、付けた物と同じ */
export async function opensSame(h: Hand, at: Page | Locator, f: Sample): Promise<Opened> {
  const { page } = h;
  const asked: string[] = [];
  const note = (r: Request): void => void asked.push(pathname(r.url()));
  const got: Opened = { id: "", url: "" };
  const isIt = async (r: Response): Promise<boolean> => {
    const id = FILE_RE.exec(pathname(r.url()))?.[1];
    if (!id || r.request().method() !== "GET" || r.status() !== 200) return false;
    const data = ((await r.json().catch(() => ({}))) as { data?: { name?: string; url?: string } }).data;
    if (data?.name !== f.name || !data.url) return false; // 本文の画像も同じ口を読むので、名前で見分ける
    Object.assign(got, { id, url: data.url });
    return true;
  };
  page.context().on("request", note);
  try {
    const [, tab] = await Promise.all([
      page.waitForResponse(isIt, { timeout: ANSWER_MS }),
      page.waitForEvent("popup", { timeout: ANSWER_MS }),
      press(h, button(at, `${f.name}を開く`)),
    ]);
    await expect.poll(() => asked.includes(pathname(got.url)), "新しい窓が、その物の住所を開く").toBe(true);
    const r = await fetch(got.url);
    expect(r.status, "期限つきの住所から読める").toBe(200);
    const bytes = Buffer.from(await r.arrayBuffer());
    if (!tab.isClosed()) await tab.close();
    expect(bytes.length, "大きさが同じ").toBe(f.buffer.length);
    expect(sha(bytes), "中身が同じ").toBe(sha(f.buffer));
    return got;
  } finally {
    page.context().off("request", note);
  }
}
/** もう開けない：付けた本人が口に聞いても、前にもらった住所（期限の内）でも 404 */
export async function goneForGood(page: Page, was: Opened): Promise<void> {
  expect((await readAs(page, `/attachments/${was.id}/file`)).status, "付けた本人も開けない").toBe(404);
  expect((await fetch(was.url)).status, "前にもらった住所でも開けない").toBe(404);
}

// ---------------------------------------------------------------- やり取り（右のパネル）
/** パネルを開いて「やり取り」のタブにする（閉じていれば引き金を押す。開いた人の覚えは描いた後に効くので、見えるまでを 1 まとまりでやり直す） */
export async function showTalk(h: Hand): Promise<void> {
  const { page } = h;
  await expect(async () => {
    if (!(await dock(page).isVisible())) await dockTrigger(page).click({ timeout: 1_000 });
    await expect(dock(page)).toBeVisible({ timeout: 1_000 });
  }).toPass({ timeout: ANSWER_MS });
  const tab = dockTabs(page).getByRole("button", { name: /^やり取り/ });
  await press(h, tab);
  await expect(tab).toHaveAttribute("aria-current", "true");
}
export const postWith = (page: Page, words: string): Locator =>
  dock(page).locator("article.k-talk-post").filter({ hasText: words });
/** ファイルを添えて書き込む。書き込む口の答えの番号を返す */
export async function sayWithFile(h: Hand, words: string, f: Sample): Promise<number> {
  const at = dock(h.page);
  await choose(h, button(at, "ファイルを添える"), f);
  await settled(at, f.name);
  await at.locator('textarea[name="message_body"]').fill(words);
  const r = await pressed(h, button(at, "書き込む"), "POST", /^\/api\/v1\/tickets\/[^/]+\/messages$/, "書き込む");
  return r.status();
}
/** 書き込みの「…」→「消す…」→ 確かめの「消す」。消す口の答えの番号を返す */
export async function removePost(h: Hand, words: string): Promise<number> {
  const { page } = h;
  await press(h, button(postWith(page, words), "この書き込みの操作"));
  await press(h, page.getByRole("menuitem", { name: "消す…", exact: true }));
  const ask = page.getByRole("alertdialog").filter({ hasText: "この書き込みを消しますか？" });
  const r = await pressed(h, button(ask, "消す"), "DELETE", /^\/api\/v1\/ticket_messages\/[^/]+$/, "書き込みを消す");
  await expect(ask).toHaveCount(0);
  return r.status();
}

// ---------------------------------------------------------------- 本文（画像・付けるファイル）
export const readBody = (page: Page): Locator => page.locator(".k-detail-doc");
const editor = (page: Page): Locator => page.getByRole("textbox", { name: "本文", exact: true });
export async function startEdit(h: Hand): Promise<void> {
  await press(h, button(h.page, "本文を直す"));
  await expect(editor(h.page)).toBeVisible();
}
/** 本文の終わりの新しい行に、「/」の小窓から画像を入れる。Enter を 2 回押すのは、終わりが箇条書きでも外の段に出るため（画像は外の段にだけ置ける） */
export async function putImage(h: Hand, shot: Sample): Promise<void> {
  const { page } = h;
  await press(h, editor(page).locator("p").first()); // 画像の上を押すと画像を選んでしまうので、字の段を押す
  await page.keyboard.press("ControlOrMeta+End");
  await page.keyboard.press("Enter");
  await page.keyboard.press("Enter");
  await page.keyboard.type("/");
  const box = page.getByRole("listbox", { name: "部品を入れる", exact: true });
  await expect(box).toBeVisible();
  await choose(h, box.getByRole("option", { name: "画像", exact: true }), shot);
  await imageShown(editor(page), shot.name);
}
/** 本文の「ファイルを置く」の枠からファイルを付ける */
export async function putFile(h: Hand, f: Sample): Promise<void> {
  const area = h.page.getByRole("group", { name: "ファイルを置く", exact: true });
  await choose(h, button(area, "ファイルを選ぶ"), f);
  await settled(h.page, f.name);
}
/** 「書き終える」を押す。本文を保存する口の答えの番号を返し、直す形が閉じるまで待つ */
export async function finishEdit(h: Hand): Promise<number> {
  const re = /^\/api\/v1\/tickets\/[^/]+\/body$/;
  const r = await pressed(h, button(h.page, "書き終える"), "PATCH", re, "本文を保存する");
  await expect(editor(h.page)).toHaveCount(0);
  return r.status();
}
/** 本文に付けた物を外す（直す形 → 「外す」→ 確かめの「外す」→ 閉じる）。外す口の答えの番号を返す */
export async function takeOff(h: Hand, f: Sample): Promise<number> {
  const { page } = h;
  await startEdit(h);
  await press(h, button(page, `${f.name}を外す`));
  const ask = page.getByRole("alertdialog").filter({ hasText: "ファイルを外しますか" });
  const re = /^\/api\/v1\/tickets\/[^/]+\/attachments\/[^/]+$/;
  const r = await pressed(h, button(ask, "外す"), "DELETE", re, "ファイルを外す");
  await expect(button(page, `${f.name}を外す`)).toHaveCount(0);
  await press(h, button(page, "書き終える")); // 本文は変えていないので、保存する口は呼ばれずに閉じる
  await expect(editor(page)).toHaveCount(0);
  return r.status();
}
/** 本文の画像が見える（描けた絵の幅が 0 でない） */
export async function imageShown(at: Locator, name: string): Promise<void> {
  const img = at.getByRole("img", { name, exact: true }).locator("img");
  const width = async (): Promise<number> =>
    (await img.count()) === 1 ? img.evaluate((el) => (el as HTMLImageElement).naturalWidth).catch(() => 0) : 0;
  await expect.poll(width, { message: "本文の画像が描ける", timeout: UP_MS }).toBeGreaterThan(0);
}

// ---------------------------------------------------------------- 分けて送る・分けて受け取る
/** go の間に、ファイルが 2 回以上に分けて Kaname の口へ送られ、どの回も受けられた事 */
export async function sentInParts(page: Page, size: number, go: () => Promise<void>): Promise<void> {
  const puts: { q: URLSearchParams; status: number }[] = [];
  const note = (r: Response): void => {
    const u = new URL(r.url());
    if (r.request().method() === "PUT" && u.pathname === "/api/uploads/local")
      puts.push({ q: u.searchParams, status: r.status() });
  };
  page.on("response", note);
  try {
    await go();
  } finally {
    page.off("response", note);
  }
  const of = Math.ceil(size / Number(puts[0]?.q.get("chunk")));
  expect(of, "1 回に送る大きさは口が決め、このファイルは分かれる").toBeGreaterThan(1);
  expect(
    puts.map((p) => [p.q.get("part"), p.q.get("parts"), p.status]),
    "決まった数に分けて順に送り、全部受けられた",
  ).toEqual(Array.from({ length: of }, (_, i) => [String(i + 1), String(of), 200]));
}
/** go の間に、size の大きさの物が 2 回以上の部分（206）で、頭から終わりまで届いた事 */
export async function gotInParts(page: Page, size: number, go: () => Promise<void>): Promise<void> {
  const parts = new Map<number, number>();
  const note = (r: Response): void => {
    const m = /^bytes (\d+)-(\d+)\/(\d+)$/.exec(r.headers()["content-range"] ?? "");
    if (r.status() === 206 && m && Number(m[3]) === size && pathname(r.url()).startsWith("/api/auth-ext/files/"))
      parts.set(Number(m[1]), Number(m[2]));
  };
  page.on("response", note);
  try {
    await go();
  } finally {
    page.off("response", note);
  }
  expect(parts.size, "大きい画像は分けて受け取る").toBeGreaterThan(1);
  let next = 0;
  while (parts.has(next)) next = parts.get(next)! + 1;
  expect(next, "部分がすき間なく終わりまでつながる").toBe(size);
}

// ---------------------------------------------------------------- CSV で取り込む（広い画面だけ。スマホの幅には入口を出さない決め）
const CSV = "CSV で取り込む";
export const csvDialog = (page: Page): Locator => page.getByRole("dialog", { name: CSV, exact: true });
export const csvList = (page: Page, name: string): Locator =>
  csvDialog(page).getByRole("list", { name, exact: true }).getByRole("listitem");
export const rowOf = (page: Page, title: string): Locator =>
  page.locator("tbody tr[data-ticket]").filter({ has: page.getByText(title, { exact: true }) });
/** グループの一覧から小窓を開き、CSV を選んで「中身を確かめる」まで。下見の口の答えの番号を返す */
export async function checkCsv(h: Hand, scope: string, rows: readonly (readonly string[])[]): Promise<number> {
  const { page } = h;
  expect((await page.goto(`/tickets?scope=${scope}`))?.status()).toBe(200);
  await press(h, button(page, CSV));
  const buffer = Buffer.from(rows.map((r) => r.join(",")).join("\r\n"), "utf8");
  const input = csvDialog(page).getByLabel("取り込む CSV のファイル");
  await input.setInputFiles({ name: "依頼の一覧.csv", mimeType: "text/csv", buffer });
  await expect(csvDialog(page)).toContainText(`依頼の一覧.csv（${rows.length - 1} 行）`);
  await press(h, button(csvDialog(page), "次へ"));
  const go = button(csvDialog(page), "中身を確かめる");
  return (await pressed(h, go, "POST", /^\/api\/v1\/ticket_imports$/, "CSV の中身を確かめる")).status();
}
/** 「N 件を取り込む」を押す。取り込む口の答えの番号を返す */
export async function commitCsv(h: Hand, n: number): Promise<number> {
  const go = button(csvDialog(h.page), `${n} 件を取り込む`);
  return (await pressed(h, go, "POST", /^\/api\/v1\/ticket_imports\/[^/]+\/commit$/, "CSV を取り込む")).status();
}
export async function closeCsv(h: Hand): Promise<void> {
  await press(h, button(csvDialog(h.page).locator(".k-dialog-actions"), "閉じる"));
  await expect(csvDialog(h.page)).toHaveCount(0);
}

// ---------------------------------------------------------------- 片づけ（画面と同じブラウザから、本人のログインの印で口を呼ぶ）
async function ask(
  page: Page,
  method: "POST" | "DELETE",
  path: string,
  body?: Record<string, unknown>,
): Promise<{ status: number; id: string }> {
  return page.evaluate(
    async ([url, m, json]) => {
      const token = window.localStorage.getItem("kaname.token") ?? "";
      const res = await fetch(url, {
        method: m,
        headers: {
          authorization: `Bearer ${token}`,
          "idempotency-key": crypto.randomUUID(),
          ...(json === null ? {} : { "content-type": "application/json" }),
        },
        ...(json === null ? {} : { body: json }),
      });
      const data = ((await res.json().catch(() => ({}))) as { data?: { id?: string } }).data;
      return { status: res.status, id: data?.id ?? "" };
    },
    [`${API}/api/v1${path}`, method, body === undefined ? null : JSON.stringify(body)] as const,
  );
}
/** 頁が上げ終えたファイルの id を into に足す（途中で落ちて、どこにも付かなかった物も片づけるため） */
export function noteUploads(page: Page, into: Set<string>): void {
  page.on("response", (r) => {
    if (r.request().method() !== "POST" || !/^\/api\/uploads\/attachments\/[^/]+\/done$/.test(pathname(r.url())))
      return;
    r.json().then(
      (j: { data?: { attachment?: { id?: string } } }) => {
        if (j.data?.attachment?.id) into.add(j.data.attachment.id);
      },
      () => undefined, // 頁が先に閉じた：片づけの終わりの確かめには出ない（上げただけの物は 7 日で使えなくなる）
    );
  });
}
interface Row {
  id: string;
  title: string;
}
async function readList<T>(page: Page, path: string): Promise<T[]> {
  const r = await readAs(page, path);
  expect(r.status, "片づける物の読み直し").toBe(200);
  return (r.data as T[] | null) ?? [];
}
/** この会社のチケットのうち、試験の印（題名の「統合テスト」）の付いた物 */
const mine = async (page: Page): Promise<Row[]> =>
  (await readList<Row>(page, "/tickets?view=all&limit=100")).filter((t) => t.title.includes("統合テスト"));

async function emptyTicket(page: Page, id: string): Promise<void> {
  type Item = { id: string; kind: string; message: { can_delete?: boolean } | null };
  for (const m of await readList<Item>(page, `/tickets/${id}/timeline?limit=100`))
    if (m.kind === "post" && m.message?.can_delete)
      expect((await ask(page, "DELETE", `/ticket_messages/${m.id}`)).status, "書き込みを消す").toBe(200);
  const detail = await readAs(page, `/tickets/${id}`);
  expect(detail.status, "片づけるチケットの読み直し").toBe(200);
  for (const f of (detail.data as { attachments?: { id: string }[] | null }).attachments ?? [])
    expect((await ask(page, "DELETE", `/tickets/${id}/attachments/${f.id}`)).status, "ファイルを外す").toBe(200);
}
/** どこにも付いていないファイルを消す口は無いので、書き込みに付けてから、その書き込みを消す */
async function dropLoose(page: Page, ticket: string, file: string): Promise<void> {
  const said = await ask(page, "POST", `/tickets/${ticket}/messages`, { body: "片づけ", attachment_ids: [file] });
  expect(said.status, "付いていないファイルを書き込みに付ける").toBe(201);
  expect((await ask(page, "DELETE", `/ticket_messages/${said.id}`)).status, "その書き込みを消す").toBe(200);
}
const stillOpen = async (page: Page, file: string): Promise<boolean> =>
  (await readAs(page, `/attachments/${file}/file`)).status === 200;

/** 試験が作った物を全部消す：書き込み → 付いたファイル → 付いていないファイル → チケット（CSV で入った物も）。消えた事を読み直しで確かめる。
 *  置き場の実体は、次に上げ先を求めた時に製品が消す（attachments/sweep.ts）ので、最後に上げ先だけを 1 回求める（体は送らない） */
export async function tidyUp(page: Page, uploaded: ReadonlySet<string>): Promise<void> {
  expect((await page.goto("/tickets"))?.status()).toBe(200);
  const tickets = await mine(page);
  for (const t of tickets) await emptyTicket(page, t.id);
  for (const file of uploaded)
    if (tickets[0] && (await stillOpen(page, file))) await dropLoose(page, tickets[0].id, file);
  for (const t of tickets) expect((await ask(page, "DELETE", `/tickets/${t.id}`)).status, "チケットを消す").toBe(200);
  expect(await mine(page), "試験のチケットが 1 枚も残っていない").toHaveLength(0);
  for (const file of uploaded) expect(await stillOpen(page, file), "上げたファイルがもう開けない").toBe(false);
  if (uploaded.size === 0) return;
  const kick = await ask(page, "POST", "/attachments/uploads", { name: "片づけ.txt", size: 1, mime: "text/plain" });
  expect(kick.status, "置き場の片づけを起こす").toBe(201);
}
