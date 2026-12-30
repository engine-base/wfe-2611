// K-2068（P-08・P-09）：会話の星と探す、画面をまたいで使う右のパネル、作る画面の会話を、端から端まで押す（PC の Chromium）。
//   ログイン・口・DB は本物。作り物は AI の答えだけ：本物の Bridge の輪を回し、CLI を偽物に差す。流れは _lib/e2e-2-talk.ts（iPhone の形と同じ）。行は 11_tickets/K-2068.md
import { test, type Page } from "@playwright/test";
import { hideRealBridge } from "../_lib/api";
import { startTalkBridge, type Hand } from "../_lib/e2e-2";
import { createTalkFlow, dockFlow, starFlow } from "../_lib/e2e-2-talk";
import { Mailbox } from "../_lib/mailbox";
import { newcomer, ownIp, type Newcomer } from "../_lib/newcomer";

test.use({ viewport: { width: 1440, height: 900 } });
test.describe.configure({ timeout: 180_000 });
const box = new Mailbox();
let bridge: { stop: () => void } | null = null;
test.beforeAll(() => box.open());
test.afterAll(() => box.close());
test.afterEach(() => {
  bridge?.stop();
  bridge = null;
});

/** ログインした人と、つながった PC */
async function enter(page: Page, tag: string): Promise<[Hand, Newcomer]> {
  await ownIp(page.context(), 77);
  await hideRealBridge(page);
  const me = await newcomer(page, box, tag);
  const hand = { page, phone: false };
  bridge = await startTalkBridge(hand, me);
  return [hand, me];
}

test("K2068-UI-211 2 つ話して片方に星を付け、星だけに絞り、話した中身の言葉で探す。読み直しても星が残る", async ({
  page,
}) => {
  await starFlow(...(await enter(page, "星と探す")));
});

test("K2068-UI-212 右のパネルで改行して送り、書きかけのまま画面を移っても会話と書きかけが続く。チケットの詳細で 2 つのタブを使い、見ている物を外して送る。読み直しても、会話の画面でも読める", async ({
  page,
}) => {
  await dockFlow(...(await enter(page, "右のパネル")));
});

test("K2068-UI-213 チケットを作る画面でも右のパネルで AI と話し、作ると会話がそのチケットに付く。読み直した後も会話の画面で読める", async ({
  page,
}) => {
  await createTalkFlow(...(await enter(page, "作りながら話す")));
});
