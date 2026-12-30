// ログインの印（kaname.token）を消す、試験の共通の手。
//   画面を開いたまま消すと、画面が自分で /login へ移り、続く page.goto がその移りに割り込まれて落ちる（K2065-UI-009・回 52700691060）。
//   だから先に、画面の部品が 1 つも動かない頁（絵の 1 枚）へ移ってから消す
import { expect, type Page } from "@playwright/test";

export async function dropToken(page: Page): Promise<void> {
  expect((await page.goto(new URL("/icon.svg", page.url()).href))?.status(), "絵の 1 枚が開ける").toBeLessThan(400);
  await page.evaluate(() => window.localStorage.removeItem("kaname.token"));
}
