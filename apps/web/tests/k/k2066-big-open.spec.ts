// K-2066 口の答えに載らない大きさ（4.4MB 超）のファイルが、画面の中で見えて、保存できる。行 ID（K2066-UI-04x）は 11_tickets/K-2066.md の表。
//   口・CORS・CSP は本物のまま（答えの差し替えをしない）。上げるのも本物の受け口（3MB ずつ）。
//   PDF の中の描きは、頭の無いブラウザに PDF の表示の部品が無い事が在るので見ない：枠の住所と大きさ・受け取った中身・守りの違反 0 までを見る
import { createHash } from "node:crypto";
import { expect, test, type Download, type Locator, type Page, type Response } from "@playwright/test";
import { admin, hideRealBridge, setupStep, uniq } from "../_lib/api";
import { docOf, makeTicket, openTicket, para, readBody } from "../_lib/f4-flow";
import { Mailbox } from "../_lib/mailbox";
import { newcomer, ownIp, type Newcomer } from "../_lib/newcomer";
import { asPerson } from "../_lib/prep";
import { testPdf } from "../_lib/test-pdf";

test.use({ viewport: { width: 1440, height: 900 } });
test.describe.configure({ timeout: 180_000 });
const box = new Mailbox();
test.beforeAll(() => box.open());
test.afterAll(() => box.close());

/** 口の答えに載る上限（4.4MB）を超え、2 回に分かれる大きさ */
const BIG = 5 * 1024 * 1024;
const sha = (b: Buffer): string => createHash("sha256").update(b).digest("hex");
interface Sample {
  name: string;
  mimeType: string;
  buffer: Buffer;
}
/** 1x1 の PNG の後ろに詰め物をした物（読む側は、絵の終わりの後ろを飛ばす） */
const bigPng = (name: string): Sample => {
  const png = Buffer.from(
    "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==",
    "base64",
  );
  return { name, mimeType: "image/png", buffer: Buffer.concat([png, Buffer.alloc(BIG - png.length, name)]) };
};

interface FilesWatch {
  csp: string[];
  live: (url: string) => Promise<boolean>;
  /** その blob: の住所の中身（画面が部分をつないだ物）の sha256 */
  sha: (url: string) => Promise<string>;
}
/** CSP の違反と、今生きている blob: の住所とその中身を、頁の中で控える */
async function watchFiles(page: Page): Promise<FilesWatch> {
  const csp: string[] = [];
  page.on("console", (m) => {
    if (m.text().startsWith("[k2066-csp]")) csp.push(m.text());
  });
  await page.addInitScript(() => {
    document.addEventListener("securitypolicyviolation", (e) =>
      console.info(`[k2066-csp] ${e.effectiveDirective} ${e.blockedURI}`),
    );
    const live = new Map<string, Blob | MediaSource>();
    Object.assign(window, { k2066Live: live });
    const [make, drop] = [URL.createObjectURL.bind(URL), URL.revokeObjectURL.bind(URL)];
    URL.createObjectURL = (o: Blob | MediaSource) => {
      const url = make(o);
      live.set(url, o);
      return url;
    };
    URL.revokeObjectURL = (url: string) => {
      live.delete(url);
      drop(url);
    };
  });
  const live = (url: string): Promise<boolean> =>
    page.evaluate((u) => (window as unknown as { k2066Live: Map<string, unknown> }).k2066Live.has(u), url);
  const shaOf = (url: string): Promise<string> =>
    page.evaluate(async (u) => {
      const blob = (window as unknown as { k2066Live: Map<string, unknown> }).k2066Live.get(u);
      if (!(blob instanceof Blob)) throw new Error("画面が作った中身が無い");
      const hash = await crypto.subtle.digest("SHA-256", await blob.arrayBuffer());
      return [...new Uint8Array(hash)].map((b) => b.toString(16).padStart(2, "0")).join("");
    }, url);
  return { csp, live, sha: shaOf };
}
/** 道に当たる 206 の答えの場所を集める。中身はここで読まない：画面は res.blob() で受け取るので、試験の側の記録には中身が残らず空になる */
function partsOf(page: Page, path: RegExp): { ranges: () => string[] } {
  const seen: string[] = [];
  page.on("response", (r: Response) => {
    if (r.status() !== 206 || !path.test(new URL(r.url()).pathname)) return;
    seen.push(r.headers()["content-range"] ?? "");
  });
  return { ranges: () => seen };
}
const FILES = /\/api\/auth-ext\/files\//;
const DOWNLOAD = /\/agent\/artifacts\/[^/]+\/download$/;

async function enter(page: Page, tag: string): Promise<Newcomer> {
  await ownIp(page.context(), 67);
  await hideRealBridge(page);
  return newcomer(page, box, tag);
}
/** 本物の口で上げる（求める → 3MB ずつ置く → 終わりを知らせる）。付けた物の id を返す */
async function upload(page: Page, me: Newcomer, f: Sample): Promise<string> {
  const at = await asPerson(page, me.token, "POST", "/attachments/uploads", {
    name: f.name,
    size: f.buffer.length,
    mime: f.mimeType,
  });
  expect(at.status, "上げ先を求める口が受ける").toBe(201);
  const [to, done] = [String(at.data!["upload_url"]), String(at.data!["done_url"])];
  const chunk = Number(new URL(to).searchParams.get("chunk"));
  const parts = Math.ceil(f.buffer.length / chunk);
  for (let n = 1; n <= parts; n++) {
    const r = await fetch(`${to}&part=${n}&parts=${parts}`, {
      method: "PUT",
      headers: { "content-type": f.mimeType },
      body: new Uint8Array(f.buffer.subarray((n - 1) * chunk, n * chunk)),
    });
    expect(r.status, `${n} 番目の部分を置ける`).toBe(200);
  }
  const r = await fetch(done, { method: "POST" });
  expect(r.status, "上げ終わりの受け口が受ける").toBe(200);
  return ((await r.json()) as { data: { attachment: { id: string } } }).data.attachment.id;
}
/** 上げた PDF を、AI社員のテストの成果物として置き、横に開く（成果物を作る AI は CI で動かせないので、行だけを DB に置く） */
async function openPdf(page: Page, me: Newcomer, title: string): Promise<{ pdf: Buffer; panel: Locator }> {
  const f = testPdf(`${title}.pdf`, "big", BIG);
  const fileId = await upload(page, me, f);
  const [w] = await admin<{ t: string; s: string; ref: string }>(
    "select m.tenant_id as t, m.scope_id as s, a.storage_ref as ref from members m, attachments a where m.id = $1 and a.id = $2",
    [me.memberId, fileId],
  );
  const { t, s, ref } = w!;
  const one = async (sql: string, v: unknown[]): Promise<string> =>
    (await admin<{ id: string }>(`${sql} returning id`, v))[0]!.id;
  const ai = await one(
    "insert into members (tenant_id, scope_id, kind_id, display_name, role_id) values ($1, $2, 'ai_employee', '報告社員', 'staff')",
    [t, s],
  );
  const employee = await one(
    "insert into ai_employees (tenant_id, scope_id, member_id, created_by) values ($1, $2, $3, $4)",
    [t, s, ai, me.memberId],
  );
  const duty = await one(
    "insert into duties (tenant_id, scope_id, ai_employee_id, name, definition_md, created_by) values ($1, $2, $3, '報告を作る', '読むだけ', $4)",
    [t, s, employee, me.memberId],
  );
  const job = await one(
    "insert into bridge_jobs (tenant_id, member_id, prompt, state_id, started_at, finished_at) values ($1, $2, 'テストで動かす', 'done', now(), now())",
    [t, me.memberId],
  );
  const art = await one(
    "insert into artifacts (tenant_id, scope_id, format_id, storage_ref, title, owner_member_id, current_version, source_job_id, created_by) values ($1, $2, 'pdf', $3, $4, $5, 1, $6, $5)",
    [t, s, ref, title, me.memberId, job],
  );
  await admin(
    "insert into artifact_versions (tenant_id, scope_id, artifact_id, version, storage_ref, size_bytes, owner_member_id) values ($1, $2, $3, 1, $4, $5, $6)",
    [t, s, art, ref, f.buffer.length, me.memberId],
  );
  await admin(
    "insert into action_runs (tenant_id, scope_id, ai_employee_id, duty_id, mode_id, status_id, started_at, finished_at, bridge_job_id, created_by) values ($1, $2, $3, $4, 'test', 'done', now(), now(), $5, $6)",
    [t, s, employee, duty, job, me.memberId],
  );
  await setupStep(me.memberId, 4);
  await page.goto("/onboard/testrun");
  await page.locator("[data-output]").filter({ hasText: title }).locator("[data-art-open]").click();
  const panel = page.locator("[data-artifact]");
  await expect(panel).toContainText(title);
  return { pdf: f.buffer, panel };
}
/** 「落とす」を押して、その名前の保存を待つ（枠の PDF が別の保存を出すブラウザが在るので、名前で絞る） */
async function save(page: Page, panel: Locator, name: string): Promise<Buffer> {
  const got = page.waitForEvent("download", (d: Download) => d.suggestedFilename() === name);
  await panel.locator("[data-art-download]").click();
  const chunks: Buffer[] = [];
  for await (const c of await (await got).createReadStream()) chunks.push(c as Buffer);
  return Buffer.concat(chunks);
}

test("K2066-UI-040 本文の画像：5MB の絵が本文に見える。3MB までの部分を Kaname の口だけから受け取り、つなぐと元と同じ。読み直しても見え、CSP の違反は 0", async ({
  page,
}) => {
  const files = await watchFiles(page);
  const me = await enter(page, "大きい絵");
  const shot = bigPng(`画面-${uniq()}.png`);
  const title = `画面を直す ${uniq()}`;
  const image = { type: "image", attrs: { caption: shot.name, attachment_id: await upload(page, me, shot) } };
  const id = await makeTicket(page, me, title, { doc: docOf(para("画面は下のとおり"), image) });
  const parts = partsOf(page, FILES);
  const drawn = readBody(page).getByRole("img", { name: shot.name, exact: true }).locator("img");
  const width = (): Promise<number> => drawn.evaluate((e) => (e as HTMLImageElement).naturalWidth);
  await openTicket(page, id, title);
  await expect(drawn).toHaveAttribute("src", /^blob:/);
  await expect.poll(width, "絵が描ける").toBeGreaterThan(0);
  const whole = await files.sha((await drawn.getAttribute("src"))!);
  expect(whole, "部分をつなぐと元と同じ").toBe(sha(shot.buffer));
  await page.reload();
  await expect(drawn).toBeVisible();
  await expect.poll(width, "読み直しても描ける").toBeGreaterThan(0);
  expect(new Set(parts.ranges()), "1 回 3MB までの 2 つに分かれる").toEqual(
    new Set([`bytes 0-${3 * 1024 * 1024 - 1}/${BIG}`, `bytes ${3 * 1024 * 1024}-${BIG - 1}/${BIG}`]),
  );
  expect(files.csp, "CSP の違反が 0").toEqual([]);
});

test("K2066-UI-041 成果物：5MB の PDF が横の枠に出て、「落とす」で題名と版の名前の、元と同じ sha256 のファイルが手元に残る。横を閉じると枠の住所は捨てられ、CSP の違反は 0", async ({
  page,
}) => {
  const files = await watchFiles(page);
  const me = await enter(page, "大きい成果物");
  const title = `年間の報告 ${uniq()}`;
  const parts = partsOf(page, FILES);
  const { pdf, panel } = await openPdf(page, me, title);
  const frame = panel.locator("iframe.apdf");
  await expect(frame).toHaveAttribute("src", /^blob:/);
  const size = await frame.boundingBox();
  expect(Math.min(size?.width ?? 0, size?.height ?? 0), "枠に大きさが在る").toBeGreaterThan(100);
  const src = (await frame.getAttribute("src"))!;
  expect(await files.live(src)).toBe(true);
  expect(parts.ranges().length, "分けて受け取った").toBeGreaterThan(1);

  expect(sha(await save(page, panel, `${title}_v1.pdf`)), "保存した物が元と同じ").toBe(sha(pdf));
  await expect(panel.locator("[data-art-download]"), "終わると字が戻る").toHaveText("いまの版を落とす");

  await panel.locator("[data-art-close]").click();
  await expect(panel).toHaveCount(0);
  await expect.poll(() => files.live(src), "閉じると住所を捨てる").toBe(false);
  expect(files.csp, "CSP の違反が 0").toEqual([]);
});

test("K2066-UI-042 途中で回線が切れても、切れた部分だけを受け取り直して、同じ中身が保存できる。何度も切れる時は訳が出て、もう一度押せば保存できる", async ({
  page,
}) => {
  const me = await enter(page, "切れる回線");
  const title = `切れる報告 ${uniq()}`;
  const { pdf, panel } = await openPdf(page, me, title);
  // 答えは作らない。頼みを切るだけ
  let cuts = 1;
  const asked: string[] = [];
  await page.route(DOWNLOAD, async (route, req) => {
    const range = req.headers()["range"] ?? "";
    asked.push(range);
    if (cuts > 0 && range !== "bytes=0-") {
      cuts--;
      return route.abort("connectionreset");
    }
    return route.continue();
  });
  const name = `${title}_v1.pdf`;
  expect(sha(await save(page, panel, name))).toBe(sha(pdf));
  const next = `bytes=${3 * 1024 * 1024}-`;
  await expect.poll(() => asked, "切れた部分だけを頼み直す").toEqual(["bytes=0-", next, next]);

  cuts = Number.POSITIVE_INFINITY;
  await panel.locator("[data-art-download]").click();
  await expect(page.getByText("落とせませんでした。もう一度押してください")).toBeVisible();
  cuts = 0;
  expect(sha(await save(page, panel, name)), "もう一度押すと保存できる").toBe(sha(pdf));
});
