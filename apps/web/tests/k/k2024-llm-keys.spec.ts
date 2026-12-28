// K-2024「AI の動かし方（/settings/llm）：会社の API キーを預ける・失効させる・キーが無効の知らせ」の画面の試験（実 Chrome・実装より先に積む）。
//   行 ID（K2024-UI-012〜016）は 11_tickets/K-2024.md の表と 1 対 1。正の絵は下絵 /dev/mock/v2/v2-llm-routes の状態 key・alert。
//   ログイン・外枠・役は本物（signupViaApi＝会社を作った管理者）。口だけを網の手前で差し替える（道具 k2024-kit.ts）。
//   画面に見えた字だけで裏の終わりを決めない：書く操作は、口に届いた体と回数を待ってから見る。固定の待ちは使わない。
//   テストはチケットを作る人が書き、実装する人は変えない（D-128.125）
import { expect, test } from "@playwright/test";
import { signupViaApi } from "../_lib/api";
import { expectDisabled } from "../_lib/hydrated";
import { openAt, toast } from "./f10-kit";
import {
  bandBtn,
  BASE,
  dialog,
  dialogBtn,
  fail,
  invalidKey,
  keyAct,
  keyInput,
  keyRow,
  keysCard,
  KEY_TITLE,
  mock,
  PAGE_003,
  PATH,
  radio,
  SEC,
  TYPED_KEY,
  withKey,
  type Answer,
} from "./k2024-kit";

/** Anthropic のキーが無効と分かった答え（動かす道は会社の API キー） */
const INVALID: Answer = { ...withKey(BASE, invalidKey("anthropic", "Anthropic")), default_route: "byok" };

let owner: Awaited<ReturnType<typeof signupViaApi>>;
test.beforeAll(async () => {
  owner = await signupViaApi("株式会社ENGINE BASE");
});

test("K2024-UI-012 キーを預ける：行の「OpenAI：預ける」→ 小窓（題・副題・欄が空の間は押せない）→ キーを入れて「確かめて預ける」→ 預ける口に 1 回 → 小窓が閉じ・行が有効・知らせ・入れた字が頁に残らない。箱の頭「キーを預ける」は有効でない最初の提供者", async ({
  page,
}) => {
  const api = await mock(page, BASE);
  await openAt(page, owner.token, PATH);
  await keyAct(page, "OpenAI", "預ける").click();
  await expect(dialog(page)).toBeVisible();
  await expect(dialog(page)).toContainText("OpenAI");
  await expect(dialog(page)).toContainText(
    "貼り付けた瞬間に暗号化して保管され、画面には二度と出ません。提供者に 1 回だけ確かめます。",
  );
  await expect(dialog(page)).toContainText("キーは AI にも運営にも渡りません。");
  await expect(keyInput(page)).toHaveValue("");
  await expect(keyInput(page)).toHaveAttribute("type", "password");
  await expectDisabled(dialogBtn(page, "確かめて預ける"));
  await keyInput(page).fill(TYPED_KEY);
  await expect(dialogBtn(page, "確かめて預ける")).toBeEnabled();
  await dialogBtn(page, "確かめて預ける").click();
  await expect.poll(() => api.keyPuts.length).toBe(1);
  await expect.poll(() => api.keyPuts[0]).toEqual({ provider: "openai", body: { api_key: TYPED_KEY } });
  await expect(dialog(page)).toHaveCount(0);
  await expect(toast(page)).toContainText("OpenAI のキーを預けました");
  await expect(keyRow(page, "OpenAI")).toContainText("有効");
  await expect(keyRow(page, "OpenAI")).toContainText("預けた人 高本 聖斗");
  await expect(keyAct(page, "OpenAI", "失効させる")).toBeEnabled();
  // 入れた字は頁のどこにも残らない（開き直した欄も空）
  expect(await page.content()).not.toContain(TYPED_KEY);
  await expect.poll(() => api.gets).toBe(1);

  // 箱の頭：有効でない最初の提供者（Anthropic・OpenAI が有効なので Google）
  await keysCard(page).getByRole("button", { name: "キーを預ける", exact: true }).click();
  await expect(dialog(page)).toContainText("Google");
  await expect(keyInput(page)).toHaveValue("");
});

test("K2024-UI-013 小窓の「やめる」・Esc は口を呼ばずに閉じ、開き直すと欄は空。預ける口の答えを待つ間は 2 つのボタンが押せず、口は 1 回だけ", async ({
  page,
}) => {
  const api = await mock(page, BASE);
  await openAt(page, owner.token, PATH);
  await keyAct(page, "Google", "預ける").click();
  await keyInput(page).fill(TYPED_KEY);
  await dialogBtn(page, "やめる").click();
  await expect(dialog(page)).toHaveCount(0);
  await keyAct(page, "Google", "預ける").click();
  await expect(keyInput(page)).toHaveValue("");
  await keyInput(page).fill(TYPED_KEY);
  await page.keyboard.press("Escape");
  await expect(dialog(page)).toHaveCount(0);
  expect(api.keyPuts).toHaveLength(0);
  await expect(keyRow(page, "Google")).toContainText("未登録");

  // 答えを待つ間
  await keyAct(page, "Google", "預ける").click();
  await expect(keyInput(page)).toHaveValue("");
  await keyInput(page).fill(TYPED_KEY);
  const release = api.hold();
  await dialogBtn(page, "確かめて預ける").click();
  await expect.poll(() => api.keyPuts.length).toBe(1);
  await expectDisabled(dialogBtn(page, "確かめて預ける"));
  await expectDisabled(dialogBtn(page, "やめる"));
  await dialogBtn(page, "確かめて預ける")
    .click({ force: true })
    .catch(() => undefined);
  release();
  await expect(toast(page)).toContainText("Google のキーを預けました");
  await expect(dialog(page)).toHaveCount(0);
  await expect.poll(() => api.keyPuts).toHaveLength(1);
});

test("K2024-UI-014 預ける口が断った：422・E-LLM-007 は知らせ「このキーは、提供者に受け付けられませんでした」、502・E-LLM-008 は「提供者に確かめられませんでした。キーは預かっていません」。小窓は開いたまま・行は未登録のまま・もう一度押せる", async ({
  page,
}) => {
  const api = await mock(page, BASE);
  await openAt(page, owner.token, PATH);
  await keyAct(page, "OpenAI", "預ける").click();
  await keyInput(page).fill(TYPED_KEY);

  api.keyPut = () => fail(422, "E-LLM-007", { error: "validation_failed" });
  await dialogBtn(page, "確かめて預ける").click();
  await expect.poll(() => api.keyPuts.length).toBe(1);
  await expect(toast(page)).toContainText("このキーは、提供者に受け付けられませんでした");
  await expect(dialog(page)).toBeVisible();
  await expect(dialogBtn(page, "確かめて預ける")).toBeEnabled();

  api.keyPut = () => fail(502, "E-LLM-008", { error: "bad_gateway" });
  await dialogBtn(page, "確かめて預ける").click();
  await expect.poll(() => api.keyPuts.length).toBe(2);
  await expect(toast(page).last()).toContainText("提供者に確かめられませんでした。キーは預かっていません");
  await expect(dialog(page)).toBeVisible();
  await expect.poll(() => api.keyPuts[1]).toEqual({ provider: "openai", body: { api_key: TYPED_KEY } });

  await dialogBtn(page, "やめる").click();
  await expect(keyRow(page, "OpenAI")).toContainText("未登録");
  await expect(keyAct(page, "OpenAI", "預ける")).toBeEnabled();
  await expect.poll(() => api.gets).toBe(1);
});

test("K2024-UI-015 失効させる：行の「Anthropic：失効させる」→ 失効の口 1 回 → 行が未登録・「まだ預けていません」・操作が「預ける」・知らせ。口が 503 なら行は有効のままで正本の文", async ({
  page,
}) => {
  const api = await mock(page, BASE);
  await openAt(page, owner.token, PATH);
  const keyDelete = api.keyDelete;
  api.keyDelete = () => fail(503, "E-PAGE-003", { error: "unavailable" });
  await keyAct(page, "Anthropic", "失効させる").click();
  await expect.poll(() => api.keyDeletes.length).toBe(1);
  await expect(toast(page)).toContainText(PAGE_003);
  await expect(keyRow(page, "Anthropic")).toContainText("有効");
  await expect(keyAct(page, "Anthropic", "失効させる")).toBeEnabled();

  api.keyDelete = keyDelete;
  await keyAct(page, "Anthropic", "失効させる").click();
  await expect.poll(() => api.keyDeletes.length).toBe(2);
  await expect.poll(() => api.keyDeletes).toEqual(["anthropic", "anthropic"]);
  await expect(toast(page).last()).toContainText("Anthropic のキーを失効させました");
  await expect(keyRow(page, "Anthropic")).toContainText("未登録");
  await expect(keyRow(page, "Anthropic")).toContainText("まだ預けていません");
  await expect(keyAct(page, "Anthropic", "預ける")).toBeEnabled();
  await expect(keyAct(page, "Anthropic", "失効させる")).toHaveCount(0);
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect.poll(() => api.gets).toBe(1);
});

test("K2024-UI-016 キーが無効の答え：帯と行の札「無効」・最終確認の日時。帯の「新しいキーを預ける」→ Anthropic の小窓 → 預けると帯が消え行が有効。帯の「Bridge に戻す」→ 保存（bridge）→ キーの知らせを片づける、の順に 1 回ずつで帯が消える", async ({
  page,
}) => {
  const api = await mock(page, INVALID);
  await openAt(page, owner.token, PATH);
  await expect(page.locator(SEC)).toContainText(KEY_TITLE);
  await expect(page.locator(SEC)).toContainText(
    "Anthropic のキーが無効です（提供者が受け付けませんでした）。新しいキーを預けるか、動かす道を Bridge か運営マネージドに戻してください。動いていた仕事は止めてあります。",
  );
  await expect(keyRow(page, "Anthropic")).toContainText("無効");
  await expect(keyRow(page, "Anthropic")).toContainText("最終確認 12/26 08:40");
  await expect(keyAct(page, "Anthropic", "新しいキーを預ける")).toBeEnabled();
  await expect(radio(page, "llm-default", "byok")).toBeChecked();

  // 主の操作：無効の提供者の小窓 → 預ける
  await bandBtn(page, "新しいキーを預ける").click();
  await expect(dialog(page)).toContainText("Anthropic");
  await keyInput(page).fill(TYPED_KEY);
  await dialogBtn(page, "確かめて預ける").click();
  await expect.poll(() => api.keyPuts.length).toBe(1);
  await expect.poll(() => api.keyPuts[0]?.provider).toBe("anthropic");
  await expect(toast(page)).toContainText("Anthropic のキーを預けました");
  await expect(page.locator(SEC)).not.toContainText(KEY_TITLE);
  await expect(keyRow(page, "Anthropic")).toContainText("有効");
  expect(api.puts).toHaveLength(0);
  expect(api.keyAcks).toHaveLength(0);

  // 戻す操作：もう一度無効の答えで開き直す
  api.now = INVALID;
  await page.reload();
  await expect(page.locator(SEC)).toContainText(KEY_TITLE);
  await bandBtn(page, "Bridge に戻す").click();
  await expect.poll(() => api.keyAcks.length).toBe(1);
  await expect.poll(() => api.puts).toEqual([{ default_route: "bridge", offline_route: "wait" }]);
  await expect.poll(() => api.keyAcks).toEqual(["anthropic"]);
  await expect.poll(() => api.order.slice(-2)).toEqual(["put", "key-ack"]);
  await expect(toast(page).last()).toContainText("動かす道を各自の Bridge に戻しました");
  await expect(page.locator(SEC)).not.toContainText(KEY_TITLE);
  await expect(radio(page, "llm-default", "bridge")).toBeChecked();
  // 行は無効のまま（片づけたのは知らせだけ）
  await expect(keyRow(page, "Anthropic")).toContainText("無効");
  await expect(keyAct(page, "Anthropic", "新しいキーを預ける")).toBeEnabled();
});
