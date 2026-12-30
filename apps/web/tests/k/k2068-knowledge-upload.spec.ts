// K-2068（並び P-16）：ナレッジに 5MB のファイルを、画面から Kaname の口を通して置き場まで本当に上げ、AI の案を直して書き終える（PC の Chromium）。
//   流れと確かめの中身は _lib/e2e-3-knowledge.ts。iPhone の形は k2068-phone-knowledge.spec.ts。行は 11_tickets/K-2068.md
import { expect, test } from "@playwright/test";
import { hideRealBridge, uniq } from "../_lib/api";
import { openBucket, type Bucket } from "../_lib/bucket";
import { byMouse } from "../_lib/e2e-3";
import { uploadToKnowledge } from "../_lib/e2e-3-knowledge";
import { Mailbox } from "../_lib/mailbox";
import { newcomer, ownIp } from "../_lib/newcomer";
import { pairedPc } from "../_lib/prep";
import { watchPage } from "../_lib/screen-watch";

test.use({ viewport: { width: 1440, height: 900 } });
test.describe.configure({ timeout: 180_000 });
const box = new Mailbox();
/** 5MB の物は、口が置き場の期限つきの住所へ送る。その先に居る台の置き場 */
let bucket: Bucket;
test.beforeAll(async () => {
  bucket = await openBucket();
  await box.open();
});
test.afterAll(async () => {
  await box.close();
  await bucket?.close();
});

test("K2068-UI-307 ナレッジにファイルをアップロード：5MB のファイルが口を通って置き場まで届き、AI の案を直して書き終えると、読み直しても残る。画面は許した住所にしか送らない", async ({
  page,
}) => {
  const reroute = async (): Promise<void> => {
    await ownIp(page.context(), 73);
    await hideRealBridge(page);
  };
  await reroute();
  const me = await newcomer(page, box, "ファイル");
  const watch = watchPage(page);
  const pc = await pairedPc(page, me.token, "試験の PC");
  try {
    await uploadToKnowledge(page, me, pc, `rule-${uniq()}`, { press: byMouse, narrow: false, editBody: true, reroute });
  } finally {
    await pc.close();
  }
  expect(watch.take(), "ブラウザの誤りと 5xx が 0").toEqual([]);
});
