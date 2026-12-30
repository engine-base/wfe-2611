// K-2068（並び P-27）：iPhone の形（WebKit・402 の幅・指）で、使った量を 5 時間の枠と週の枠で読み、枠切れの 1 文が会話に出るまで。
//   iPhone は Bridge を入れられない端末なので、自分の設定の「使った量」の箱は出ない作り。だから値は「メンバーの詳しく」で読む
//   （知らせる割合・いつも使う PC は PC の形だけ：k2068-usage.spec.ts）。CLI だけ偽物。行は 11_tickets/K-2068.md
import { expect, test, type Page } from "@playwright/test";
import { hideRealBridge, uniq } from "../_lib/api";
import { byTouch } from "../_lib/e2e-3";
import { answered, loopOf, memberUsage, openTalk, quotaStopped, say } from "../_lib/e2e-3-usage";
import { Mailbox } from "../_lib/mailbox";
import { newcomer, ownIp } from "../_lib/newcomer";
import { pairedPc } from "../_lib/prep";
import { watchPage, type Watch } from "../_lib/screen-watch";
import { INSTALL_MS, PHONE, openHttp, readyWebkit } from "../_lib/webkit-phone";

test.use(PHONE);
test.describe.configure({ timeout: 240_000 });
const box = new Mailbox();
let watch: Watch;

test.beforeAll(async ({ browserName }) => {
  test.setTimeout(INSTALL_MS + 60_000);
  expect(browserName, "iPhone の形は WebKit で流す").toBe("webkit");
  await readyWebkit();
  await box.open();
});
test.afterAll(() => box.close());
const BASE = "http://127.0.0.1:3124";
async function prepare(page: Page, base: string): Promise<void> {
  await openHttp(page.context(), base);
  await ownIp(page.context(), 74);
  await hideRealBridge(page);
}
test.beforeEach(async ({ page, baseURL }) => {
  await prepare(page, baseURL ?? BASE);
  watch = watchPage(page);
});
test.afterEach(() => {
  if (test.info().status === "passed") expect(watch.take(), "ブラウザの誤りと 5xx が 0").toEqual([]);
});

test("K2068-UI-312 iPhone の形で使った量を読む：自分の AI に話すと 5 時間の枠と週の枠の値がメンバーの詳しくに出る。枠切れは会話の 1 文に出て、値も替わる", async ({
  page,
}) => {
  const me = await newcomer(page, box, "電話の量");
  const ai = `${me.name}のAI`;
  const short = me.name.split(" ")[0]!;
  const pc = await pairedPc(page, me.token, "試験の PC");
  const stop = loopOf(pc.token()!);
  try {
    await openTalk(page, ai);
    await say(page, ai, `9 月の請求をまとめて ${uniq()}`, byTouch);
    await answered(page);
    const first = await memberUsage(page, me.memberId, short, byTouch, (p) => p.five > 0 && p.week > 0);
    await openTalk(page, ai);
    await say(page, ai, `枠切れになるまで使って ${uniq()}`, byTouch);
    await quotaStopped(page, ai);
    const full = await memberUsage(page, me.memberId, short, byTouch, (p) => p.five >= 100);
    expect(full.five, "使い切った後の値に替わる").toBeGreaterThan(first.five);
  } finally {
    stop();
    await pc.close();
  }
});
