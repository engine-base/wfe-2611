// 自分のAIとの会話（components/ai の AgentChat）を試験から押す道具。中身は共通の会話の部品 AiTalk（components/k/talk・K-2060）なので、探し方もここ 1 つに置く
import { expect, type Locator, type Page } from "@playwright/test";

type At = Page | Locator;
const pageOf = (at: At): Page => ("goto" in at ? at : at.page());
/** 会話の箱 */
export const talkOf = (at: At): Locator => at.locator(".k-aitalk");
/** 流れる箱（巻くのはここだけ） */
export const flowOf = (at: At): Locator => at.locator(".k-aitalk-flow");
export const rowsOf = (at: At): Locator => at.locator(".k-aitalk-rows > li");
/** 書く欄 */
export const boxOf = (at: At, ai = "自分のAI"): Locator =>
  at.getByRole("textbox", { name: `${ai} に話す`, exact: true });
/** 自分が送った言葉の行 */
export const mineOf = (at: At): Locator => at.locator('.k-aitalk-rows > li[data-kind="me"]');
/** 書き終わった返事の行（書きかけと、話し始める前の最初の返事は含めない） */
export const repliesOf = (at: At): Locator =>
  at.locator('.k-aitalk-rows > li[data-kind="ai"]:not([data-row="opening"]):not(:has([data-live]))');
/** 作業中の行 */
export const workOf = (at: At): Locator => at.locator(".k-aitalk-work");
export const stopOf = (at: At): Locator => at.locator('.k-aitalk-send[data-do="stop"]');
export const pickOf = (at: At, k: "mode" | "model" | "effort"): Locator => at.locator(`[data-pick="${k}"]`);
/** 付けた資料（上げ終わった物） */
export const attachedOf = (at: At): Locator => at.locator('.k-aitalk-file[data-state="ok"]');
/** 声で入力の「聞いています」の帯 */
export const hearOf = (at: At): Locator => at.locator(".k-aitalk-hear");

export async function sayTo(at: At, text: string): Promise<void> {
  await boxOf(at).fill(text);
  await boxOf(at).press("Enter");
}
/** 「＋」の中の 1 つを押す（箱は欄の外に描かれるので、画面から探す） */
export async function plusOf(at: At, name: string): Promise<void> {
  await at.getByRole("button", { name: "足す", exact: true }).click();
  await pageOf(at).getByRole("menuitem", { name }).click();
}
/** 「＋」から資料を選び、上げ終わるまで待つ */
export async function attachTo(at: At, file: { name: string; mimeType: string; buffer: Buffer }): Promise<void> {
  const chooser = pageOf(at).waitForEvent("filechooser");
  await plusOf(at, "資料・画像を付ける");
  await (await chooser).setFiles([file]);
  await expect(attachedOf(at)).toContainText(file.name, { timeout: 20_000 });
}
/** 最後に送った言葉を書き直して送る（その時点から新しい会話になる） */
export async function rewriteLast(at: At, text: string): Promise<void> {
  await mineOf(at).last().hover();
  await mineOf(at).last().getByRole("button", { name: "書き直す" }).click();
  await at.getByRole("textbox", { name: "言葉を書き直す" }).fill(text);
  await at.getByRole("button", { name: "書き直して送る" }).click();
}
