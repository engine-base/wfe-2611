// K-2068 の端から端の試験（PC の Chromium・チケットまわりの 1）：今日やること（P-01）・渡されたもの（P-02）・0 件から AI と話して作る（P-03）。
//   本物の口・本物の DB。流れは _lib/e2e-1.ts と _lib/e2e-1-ai.ts（iPhone の形と同じ手順）。AI の答えだけは CI 用の PC の代わりが返す
import { expect, test, type Page } from "@playwright/test";
import { hideRealBridge } from "../_lib/api";
import { dayFlow, handFlow, type Hand } from "../_lib/e2e-1";
import { connectFromCreate, talkFlow } from "../_lib/e2e-1-ai";
import { Mailbox } from "../_lib/mailbox";
import { newcomer, ownIp, type Newcomer } from "../_lib/newcomer";
import { watchPage, type Watch } from "../_lib/screen-watch";
import { probeTalk, type TalkProbe } from "../_lib/talk-probe";

test.use({ viewport: { width: 1440, height: 900 } });
test.describe.configure({ timeout: 120_000 });
const box = new Mailbox();
test.beforeAll(() => box.open());
test.afterAll(() => box.close());
let probe: TalkProbe;
test.beforeEach(async ({ page }) => {
  probe = await probeTalk(page);
});
test.afterEach(() => probe.save(test.info()));

async function enter(page: Page, tag: string): Promise<{ me: Newcomer; h: Hand; watch: Watch }> {
  await ownIp(page.context(), 71);
  await hideRealBridge(page);
  const me = await newcomer(page, box, tag);
  return { me, h: { page, phone: false }, watch: watchPage(page) };
}
const clean = (w: Watch): void => expect(w.take(), "ブラウザの誤りと 5xx が 0").toEqual([]);

test("K2068-UI-101 今日やること：選んで確定し、1 件を終わりにし、残りを明日へ送って締める。読み直しても残る", async ({
  page,
}) => {
  const { me, h, watch } = await enter(page, "今日");
  await dayFlow(h, me);
  clean(watch);
});

test("K2068-UI-102 渡されたもの：渡した人の印つきで相手の一覧に出て、札の数が合い、受けると担当者になる。読み直しても残る", async ({
  page,
  browser,
  baseURL,
}) => {
  const { me, h, watch } = await enter(page, "渡す");
  await handFlow(h, me, browser, baseURL ?? "http://127.0.0.1:3124");
  clean(watch);
});

test("K2068-UI-103 0 件の一覧から AI と話し、案を入れて作る。一覧から開いて読み直しても残る", async ({ page }) => {
  const { me, h, watch } = await enter(page, "話して作る");
  await talkFlow(h, me);
  clean(watch);
});

test("K2068-UI-104 PC の無い人は、作る画面の［PC をつなぐ］で PC の設定に着く", async ({ page }) => {
  const { h, watch } = await enter(page, "PC なし");
  await connectFromCreate(h);
  clean(watch);
});
