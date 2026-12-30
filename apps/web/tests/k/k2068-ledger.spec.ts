// K-2068（P-14）：台帳の形を決め、左のメニューから開いて 1 件を足し、直し、段階を動かすまで。顧客リストの取り込みも 1 本（PC の Chromium）。
//   ログイン・口・DB は本物。作り物は取り込みの AI の答えだけ（_lib/e2e-2-claude.mjs）。流れは _lib/e2e-2-ledger.ts（iPhone の形と同じ）。行は 11_tickets/K-2068.md
import { expect, test, type Page } from "@playwright/test";
import { hideRealBridge } from "../_lib/api";
import { startJsonBridge } from "../_lib/e2e-2";
import { importFlow, ledgerFlow } from "../_lib/e2e-2-ledger";
import { Mailbox } from "../_lib/mailbox";
import { newcomer, ownIp, type Newcomer } from "../_lib/newcomer";
import { watchPage } from "../_lib/screen-watch";

test.use({ viewport: { width: 1440, height: 900 } });
test.describe.configure({ timeout: 150_000 });
const box = new Mailbox();
test.beforeAll(() => box.open());
test.afterAll(() => box.close());

async function enter(page: Page, tag: string): Promise<Newcomer> {
  await ownIp(page.context(), 76);
  await hideRealBridge(page);
  return newcomer(page, box, tag);
}

test("K2068-UI-209 台帳の形で台帳・段階・追加項目を足して保存し、左のメニューの台帳から 1 件を足し、直し、段階を動かす。読み直しても残る", async ({
  page,
}) => {
  await enter(page, "台帳");
  const watch = watchPage(page);
  await ledgerFlow({ page, phone: false });
  expect(watch.take(), "ブラウザの誤りと 5xx が 0").toEqual([]);
});

test("K2068-UI-210 顧客リストの CSV を自分のAI に読ませ、同じ会社の行をまとめた下書きを確かめて台帳に入れる。読み直しても残る", async ({
  page,
}) => {
  const me = await enter(page, "取り込み");
  const bridge = await startJsonBridge(me.token);
  try {
    await importFlow({ page, phone: false }, me);
  } finally {
    bridge.stop();
  }
});
