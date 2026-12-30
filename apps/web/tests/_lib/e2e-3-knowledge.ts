// 端から端の試験（K-2068・並び P-16）：ナレッジにファイルをアップロードする流れ。画面 → Kaname の口 → 置き場 → PC → 下書き → 書き終える。
//   上げる間は、ブラウザの頼みを試験の側で受け取らない（差し込みを全部外す）。だから、別の住所への許可の問い合わせ（CORS）も守りの見出し（CSP）も本物が効く。
//   見つけたい壊れ方：画面が置き場へ直に送る作り。置き場の住所は守りの見出しの connect-src に無いので、本番では必ず断られる。
//   CI で本物が動かせないのは PC の中の AI だけ：試験の PC が仕事を受け取り、資料を署名つきの住所から読み、案を本物の結果の口へ返す
import { expect, type Page, type Request, type Response } from "@playwright/test";
import { API, admin, sha256 } from "./api";
import { expectArrived } from "./arrive";
import { button, dialog, type Press } from "./e2e-3";
import { typeAtEnd } from "./f4-flow";
import { expectDisabled } from "./hydrated";
import type { Newcomer } from "./newcomer";
import type { TestPc } from "./test-pc";

/** 1 回に送れる大きさを超える、5MB と少しの字のファイル */
const SIZE = 5 * 1024 * 1024 + 321;
const bigText = (tag: string): string => {
  const line = `${tag}: write the total with tax first, then the name.\n`;
  return line.repeat(Math.ceil(SIZE / line.length)).slice(0, SIZE);
};

/** 画面が話してよい住所：画面と同じ住所と、頁の守りの見出しの connect-src に書いてある住所 */
function allowedOrigins(res: Response | null, page: Page): ReadonlySet<string> {
  const csp = res?.headers()["content-security-policy"] ?? "";
  const line = csp.split(";").find((x) => x.trim().startsWith("connect-src "));
  expect(line, "頁の守りの見出しに connect-src が在る").toBeTruthy();
  const urls = line!
    .trim()
    .split(/\s+/)
    .filter((x) => /^https?:\/\//.test(x))
    .map((x) => new URL(x).origin);
  return new Set([new URL(page.url()).origin, ...urls]);
}

interface FileJob {
  job_id: string;
  kind: string;
  attachments: { id: string; name: string; size: number }[];
}
/** 試験の PC が、ナレッジのファイルの仕事を受け取り、資料を読み、案を返す（AI の代わり）。返すのは置き場から届いた中身 */
async function readOnPc(pc: TestPc, draft: { title: string; desc: string; body: string }): Promise<Buffer> {
  const headers = { "content-type": "application/json", "x-bridge-session": pc.token() ?? "" };
  let job: FileJob | null = null;
  await expect
    .poll(
      async () => {
        const r = await fetch(`${API}/api/v1/bridge/jobs/take`, {
          method: "POST",
          headers,
          body: JSON.stringify({ protocol: 8, idle: true }),
        });
        const got = ((await r.json().catch(() => ({}))) as { data?: { job?: FileJob | null } }).data?.job ?? null;
        if (got?.kind === "knowledge_file") job = got;
        return job ? "受け取った" : `まだ（${r.status}）`;
      },
      { message: "PC がファイルの仕事を受け取る", timeout: 40_000 },
    )
    .toBe("受け取った");
  const { job_id, attachments } = job as unknown as FileJob;
  expect(attachments, "資料は 1 つ").toHaveLength(1);
  const at = await fetch(`${API}/api/v1/bridge/files/${attachments[0]!.id}?job_id=${job_id}`, { headers });
  expect(at.status, "資料の住所を受け取れる").toBe(200);
  const { url } = ((await at.json()) as { data: { url: string } }).data;
  const file = await fetch(url);
  expect(file.status, "置き場から読める").toBe(200);
  const bytes = Buffer.from(await file.arrayBuffer());
  const back = await fetch(`${API}/api/v1/bridge/jobs/${job_id}/knowledge-result`, {
    method: "POST",
    headers,
    body: JSON.stringify({ result: draft }),
  });
  expect(back.status, "案を返せる").toBe(200);
  expect(((await back.json()) as { data: { state: string } }).data.state).toBe("ready");
  return bytes;
}

export interface UploadShape {
  press: Press;
  /** 幅の狭い形（木は引き出しの中） */
  narrow: boolean;
  /** 本文にも字を足す */
  editBody: boolean;
  /** 上げ終わった後に、その形で要る差し込みを付け直す */
  reroute: () => Promise<void>;
}

/** ファイルを上げる → AI の案が入る → 直して書き終える → 読み直して残る */
export async function uploadToKnowledge(
  page: Page,
  me: Newcomer,
  pc: TestPc,
  tag: string,
  on: UploadShape,
): Promise<void> {
  const { press } = on;
  const name = `${tag}.txt`;
  const text = bigText(tag);
  const allowed = allowedOrigins(await page.goto("/knowledge"), page);
  if (on.narrow) await press(button(page, "木を開く"));
  await press(button(page, "自分の棚にページかフォルダを足す"));
  await press(button(page, "ファイルをアップロードする"));
  const d = dialog(page, "ファイルをアップロードする");
  await expectDisabled(button(d, "アップロードする"), "選ぶまで押せない");
  await d.locator('input[type="file"]').setInputFiles({ name, mimeType: "text/plain", buffer: Buffer.from(text) });
  await expect(d).toContainText(name);
  await expect(button(d, "アップロードする")).toBeEnabled();
  expect(await pc.beat(), "PC は生きている").toBeLessThan(300);

  // ここから上げ終わるまで、ブラウザの頼みに何も差し込まない
  await page.unrouteAll();
  await page.context().unrouteAll();
  const calls: Request[] = [];
  const note = (r: Request): void => {
    if (r.resourceType() === "fetch" || r.resourceType() === "xhr" || r.method() === "PUT") calls.push(r);
  };
  page.on("request", note);
  await press(button(d, "アップロードする"));
  await expectArrived(page, /\/knowledge\/[0-9a-f-]{36}$/, { timeout: 60_000, message: "出来た下書きの画面へ移る" });
  page.off("request", note);
  await on.reroute();
  await expect(d).toHaveCount(0);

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
  expect(puts.length, "大きいファイルは分けて送る").toBe(Math.ceil(SIZE / chunk));
  expect(puts.length).toBeGreaterThan(1);

  // 読み終わるまでは書き終えられない → PC が読んで案を返すと、下書きに入る
  const writing = page.getByRole("article", { name: "ページを書いている", exact: true });
  await expect(writing).toContainText("が読んでいます");
  await expectDisabled(button(writing, "書き終える"));
  const draft = { title: `請求書の決まり ${tag}`, desc: "請求書を書く時に使う", body: "請求書は税込を先に書く" };
  const got = await readOnPc(pc, draft);
  expect(got.length, "置き場に届いた大きさが同じ").toBe(SIZE);
  expect(sha256(got.toString("utf8")), "置き場に届いた中身が同じ").toBe(sha256(text));
  await expect(writing).toContainText("が読んで作った案です", { timeout: 30_000 });
  const title = writing.locator('input[name="kn_title"]');
  await expect(title).toHaveValue(draft.title);
  await expect(writing.getByRole("textbox", { name: "本文", exact: true })).toContainText(draft.body);

  // 直して書き終える
  const fixed = `${draft.title}（直した）`;
  const desc = "請求書を直す時にも使う";
  const added = "最後に宛名を確かめる";
  await title.fill(fixed);
  await writing.getByRole("textbox", { name: "1 行の説明", exact: true }).fill(desc);
  if (on.editBody) {
    await typeAtEnd(page, added);
    await expect(writing.getByRole("textbox", { name: "本文", exact: true })).toContainText(added);
  }
  await press(button(writing, "書き終える"));
  const h1 = page.getByRole("heading", { level: 1, name: fixed, exact: true });
  const anyway = button(page, "このまま作る"); // 似たページが在ると言われたら、そのまま作る
  await expect(h1.or(anyway)).toBeVisible();
  if (await anyway.isVisible()) await press(anyway);
  await expect(h1).toBeVisible();
  await page.reload();
  await expect(h1, "読み直しても題名が残る").toBeVisible();
  const body = page.getByRole("region", { name: "本文", exact: true });
  await expect(body, "読み直しても案が残る").toContainText(draft.body);
  if (on.editBody) await expect(body, "読み直しても直した分が残る").toContainText(added);
  await expect(page.locator(".k-f9-desc"), "読み直しても 1 行の説明が残る").toContainText(desc);
  const rows = await admin<{ size: string }>(
    "select size::text as size from knowledge_uploads where member_id = $1 and deleted_at is null",
    [me.memberId],
  );
  expect(rows, "上げた記録は 1 つ").toEqual([{ size: String(SIZE) }]);
}
