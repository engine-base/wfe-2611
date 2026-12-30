// K-2065 統合テスト（staging）：運営の開示資料（/ops/disclosure・K-2026・K-2063）を開いて読むだけ。
//   ★何も書かない：「新しい版を出す」は押さない（全社にお知らせが出て取り消せない）・PDF は選ばない・小窓は「やめる」で閉じる。
//     書く口が 1 回も呼ばれない事と、前と後で口の答えが同じ事も見る。置く・差し替える・断りの分岐は K-2063 の画面と口の試験が持つ。
//   ★page.route を使わない・DB は読みも書きもしない・固定の待ちを置かない。運営の鍵は道具（_lib/ops-steps.ts）の中だけで使う。
//   staging に残す物は無い。行 ID は 11_tickets/K-2065.md の表と 1 対 1
import { expect, test } from "@playwright/test";
import { enterOps } from "./_lib/ops-steps";
import { h1, readAs } from "./_lib/steps";

const PAGE = "/ops/disclosure";
type Row = Record<string, unknown>;

test("K2065-STG-03 運営の開示資料を開いて読む：見出し 3 つと口の答え → 雛形を置く（在れば差し替える）が押せて小窓が開く → 何も入れなければ置けない → やめるで閉じる。書く口は 0 回・中身は前と同じ", async ({
  page,
}) => {
  test.setTimeout(240_000);
  const writes: string[] = [];
  page.on("request", (r) => {
    const path = new URL(r.url()).pathname;
    if (path.startsWith(`/api/v1${PAGE}`) && !["GET", "HEAD", "OPTIONS"].includes(r.method()))
      writes.push(`${r.method()} ${path}`);
  });
  await enterOps(page);
  expect((await page.goto(PAGE))?.status(), "開示資料の画面が開く").toBe(200);
  await expect(h1(page, "開示資料")).toBeVisible();
  for (const name of ["開示資料の版", "DPA の雛形", "サブプロセッサ"])
    await expect(page.getByRole("heading", { name, exact: true }), `「${name}」の見出し`).toBeVisible();

  const before = await readAs(page, PAGE);
  expect(before.status, "開示資料の口が読める").toBe(200);
  const was = before.data as Row;
  expect(was["can_edit"], "試験の運営の人は変えられる人（お知らせができる）").toBe(true);
  expect(Array.isArray(was["versions"]) && Array.isArray(was["subprocessors"]), "版と会社の並びがある").toBe(true);
  expect(was, "雛形の欄がある（無い時は null）").toHaveProperty("dpa");
  await expect(page.getByRole("button", { name: "新しい版を出す", exact: true }), "見えるだけ・押さない").toBeVisible();

  const replacing = was["dpa"] !== null;
  const label = replacing ? "雛形を差し替える" : "雛形を置く";
  const open = page.getByRole("button", { name: label, exact: true });
  await expect(open).toBeEnabled();
  await expect(open, "準備中・権限なしの形でない").not.toHaveAttribute("aria-disabled", "true");
  await open.click();
  const dialog = page.getByRole("dialog", { name: label, exact: true });
  await expect(dialog).toBeVisible();
  await expect(dialog.getByLabel("法務が確かめた日")).toHaveValue("");
  await expect(dialog.getByLabel("確かめた中身")).toHaveValue("");
  await expect(dialog.getByText("置いただけでは会社に出ません", { exact: false })).toBeVisible();
  await expect(
    dialog.getByRole("button", { name: replacing ? "差し替える" : "置く", exact: true }),
    "何も入れていない間は置けない",
  ).toBeDisabled();
  await dialog.getByRole("button", { name: "やめる", exact: true }).click();
  await expect(dialog).toHaveCount(0);

  const after = await readAs(page, PAGE);
  expect(after.status).toBe(200);
  const now = after.data as Row;
  for (const key of ["dpa", "versions", "subprocessors"])
    expect(JSON.stringify(now[key]) === JSON.stringify(was[key]), `${key} は前と同じ`).toBe(true);
  expect(writes, "書く口は 1 回も呼ばれない").toEqual([]);
});
