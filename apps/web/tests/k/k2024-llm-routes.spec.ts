// K-2024「AI の動かし方（/settings/llm）を口 getLlmRoutes・updateLlmRoutes・ackLlmOverage につなぐ」の画面の試験（実 Chrome・実装より先に積む）。
//   行 ID（K2024-UI-001〜011・K2024-MK-001）は 11_tickets/K-2024.md の表と 1 対 1。会社の API キーの行（K2024-UI-012〜016）は k2024-llm-keys.spec.ts。
//   正の絵は下絵 /dev/mock/v2/v2-llm-routes（features/V2/llm-routes）。
//   ログイン・外枠・役は本物（signupViaApi＝会社を作った管理者）。AI の動かし方の口と稼働状況の口だけを網の手前で差し替える（道具 k2024-kit.ts）。
//   画面に見えた字だけで裏の終わりを決めない：書く操作は、口に届いた体と回数を待ってから見る。固定の待ちは使わない。
//   テストはチケットを作る人が書き、実装する人は変えない（D-128.125）
import { expect, test } from "@playwright/test";
import { signupViaApi } from "../_lib/api";
import { expectDisabled } from "../_lib/hydrated";
import { openAt, overflowX, toast } from "./f10-kit";
import {
  bandBtn,
  bandOf,
  BASE,
  card,
  CARDS,
  fail,
  invalidKey,
  keyAct,
  keyNone,
  keyRow,
  KEY_TITLE,
  keysCard,
  MAN,
  mock,
  MOCK,
  newest,
  NORMAL,
  ok,
  OVER_TITLE,
  PAGE_003,
  PATH,
  radio,
  routesOf,
  rowOf,
  runsDown,
  saveBtn,
  SEC,
  usageCard,
  used,
  withKey,
  type Answer,
} from "./k2024-kit";

const MEMBER_NOTE = "各自は 自分の設定 › つないだ AI でつなぎます";
/** 運営の許可が無い答え */
const NOT_ALLOWED: Answer = { ...BASE, ...routesOf(false) };

let owner: Awaited<ReturnType<typeof signupViaApi>>;
test.beforeAll(async () => {
  owner = await signupViaApi("株式会社ENGINE BASE");
});

test("K2024-UI-001 管理者が開く（下絵 default と同じ値の答え）：題・道の名前は答えの字・Bridge と「待つ」に丸・札「運営の許可あり」・Bridge の案内・キーの 3 行・62 万 / 100 万・帯なし・「保存する」は押せる・読む口は 1 回", async ({
  page,
}) => {
  const api = await mock(page, BASE);
  await openAt(page, owner.token, PATH);
  await expect(page.getByRole("heading", { level: 1, name: "AI の動かし方", exact: true })).toBeVisible();
  await expect(page.locator(SEC)).toContainText("このワークスペースの AI をどの道で動かすかを、会社で決める");
  for (const r of BASE.routes) {
    await expect(rowOf(page, "llm-default", r.key)).toContainText(r.label);
    await expect(rowOf(page, "llm-default", r.key)).toContainText(r.note);
    await expect(radio(page, "llm-default", r.key)).toBeEnabled();
  }
  for (const r of BASE.offline_routes) {
    await expect(rowOf(page, "llm-offline", r.key)).toContainText(r.label);
    await expect(rowOf(page, "llm-offline", r.key)).toContainText(r.note);
    await expect(radio(page, "llm-offline", r.key)).toBeEnabled();
  }
  await expect(radio(page, "llm-default", "bridge")).toBeChecked();
  await expect(radio(page, "llm-offline", "wait")).toBeChecked();
  await expect(rowOf(page, "llm-default", "managed")).toContainText("運営の許可あり");
  await expect(rowOf(page, "llm-default", "bridge")).not.toContainText("運営の許可あり");
  await expect(card(page, CARDS[0]!)).toContainText(MEMBER_NOTE);
  await expect(card(page, CARDS[0]!)).toContainText("使える機能はどの道でも同じです");

  await expect(keysCard(page).locator(".k-set-row")).toHaveCount(3);
  await expect(keyRow(page, "Anthropic")).toContainText("有効");
  await expect(keyRow(page, "Anthropic")).toContainText("預けた人 高本 聖斗 ・ 預けた日 12/16 ・ 最終確認 12/16 10:02");
  await expect(keyAct(page, "Anthropic", "失効させる")).toBeEnabled();
  for (const label of ["OpenAI", "Google"]) {
    await expect(keyRow(page, label)).toContainText("未登録");
    await expect(keyRow(page, label)).toContainText("まだ預けていません");
    await expect(keyAct(page, label, "預ける")).toBeEnabled();
  }
  await expect(keysCard(page)).toContainText("キーは預けるだけで、画面にも記録にも出ません");

  const bar = usageCard(page).locator('progress[aria-label="運営マネージド"]');
  await expect(bar).toHaveAttribute("value", String(62 * MAN));
  await expect(bar).toHaveAttribute("max", String(100 * MAN));
  await expect(usageCard(page)).toContainText("62 万 / 100 万トークン");
  await expect(usageCard(page)).toContainText("会社の API キー（Anthropic）");
  await expect(usageCard(page)).toContainText("18 万トークン");
  await expect(usageCard(page)).toContainText("参考・上限なし。費用は会社へ請求");
  await expect(usageCard(page)).toContainText("運営マネージドが 62% です");
  await expect(usageCard(page)).toContainText("上限に届くと、運営マネージドの AI は止まります");

  await expect(page.locator(SEC)).not.toContainText(OVER_TITLE);
  await expect(page.locator(SEC)).not.toContainText(KEY_TITLE);
  await expect(page.locator(SEC)).not.toContainText("AI は止まっています");
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(saveBtn(page)).toBeEnabled();
  await expect.poll(() => api.gets).toBe(1);
  expect(api.puts).toHaveLength(0);
});

test("K2024-UI-002 運営マネージドと「会社の API キーで動かす」を選んで保存：丸を替えた時点で Bridge の案内が消える・口に新しい組を 1 回・知らせ・丸は答えの値・読み直さない。何も替えずに押しても今の組が届く", async ({
  page,
}) => {
  const api = await mock(page, BASE);
  await openAt(page, owner.token, PATH);
  await radio(page, "llm-default", "managed").check();
  await expect(card(page, CARDS[0]!)).not.toContainText(MEMBER_NOTE);
  await radio(page, "llm-offline", "byok").check();
  await saveBtn(page).click();
  await expect.poll(() => api.puts.length).toBe(1);
  await expect.poll(() => api.puts[0]).toEqual({ default_route: "managed", offline_route: "byok" });
  await expect(toast(page)).toContainText("AI の動かし方を保存しました");
  await expect(radio(page, "llm-default", "managed")).toBeChecked();
  await expect(radio(page, "llm-offline", "byok")).toBeChecked();
  await expect(saveBtn(page)).toBeEnabled();

  // 何も替えずにもう一度（下絵の形：いつも押せて、押すと保存の知らせが出る）
  await saveBtn(page).click();
  await expect.poll(() => api.puts.length).toBe(2);
  await expect.poll(() => api.puts[1]).toEqual({ default_route: "managed", offline_route: "byok" });
  await expect(newest(page)).toContainText("AI の動かし方を保存しました");
  // 元の選びに戻すと、案内がまた出る（保存の前でも）
  await radio(page, "llm-default", "bridge").check();
  await expect(card(page, CARDS[0]!)).toContainText(MEMBER_NOTE);
  await expect.poll(() => api.gets).toBe(1);
});

test("K2024-UI-003 保存が断られた：409・E-LLM-005 は知らせ「その道は、いま選べません」と読み直しで丸が今の答えに替わる。503 は正本の文で、選びは残りもう一度押せる", async ({
  page,
}) => {
  const api = await mock(page, BASE);
  await openAt(page, owner.token, PATH);
  await radio(page, "llm-default", "managed").check();
  await expect.poll(() => api.gets).toBe(1);
  // 断りの後の読み直しは、運営が許可を外した後の答え
  api.put = () => fail(409, "E-LLM-005", { error: "conflict", field: "default_route", reason: "not_allowed" });
  api.get = () => ok(NOT_ALLOWED);
  await saveBtn(page).click();
  await expect.poll(() => api.puts.length).toBe(1);
  await expect(toast(page)).toContainText("その道は、いま選べません");
  await expect.poll(() => api.gets).toBe(2);
  await expect(radio(page, "llm-default", "bridge")).toBeChecked();
  await expectDisabled(radio(page, "llm-default", "managed"));
  await expect(rowOf(page, "llm-default", "managed")).toContainText("運営の許可が要ります");

  // 503：選びは残る
  await radio(page, "llm-default", "byok").check();
  api.put = () => fail(503, "E-PAGE-003", { error: "unavailable" });
  await saveBtn(page).click();
  await expect.poll(() => api.puts.length).toBe(2);
  await expect(newest(page)).toContainText(PAGE_003);
  await expect(radio(page, "llm-default", "byok")).toBeChecked();
  await expect(saveBtn(page)).toBeEnabled();
  await expect.poll(() => api.gets).toBe(2);
});

test("K2024-UI-004 保存の答えを待つ間：「保存する」は押せない・口は 1 回だけ", async ({ page }) => {
  const api = await mock(page, BASE);
  await openAt(page, owner.token, PATH);
  await radio(page, "llm-offline", "managed").check();
  const release = api.hold();
  await saveBtn(page).click();
  await expect.poll(() => api.puts.length).toBe(1);
  await expectDisabled(saveBtn(page));
  await saveBtn(page)
    .click({ force: true })
    .catch(() => undefined);
  release();
  await expect(toast(page)).toContainText("AI の動かし方を保存しました");
  await expect(saveBtn(page)).toBeEnabled();
  await expect.poll(() => api.puts).toHaveLength(1);
  await expect.poll(() => api.puts[0]).toEqual({ default_route: "bridge", offline_route: "managed" });
});

test("K2024-UI-005 運営の許可が無い答え：運営マネージドの丸は 2 つの箱とも押せず札「運営の許可が要ります」。上限の無い答え：「0 万トークン」「上限は決まっていません」で棒は無い", async ({
  page,
}) => {
  await mock(page, { ...NOT_ALLOWED, usage: { ...BASE.usage, managed: { tokens: 0, limit: null }, byok: [] } });
  await openAt(page, owner.token, PATH);
  for (const group of ["llm-default", "llm-offline"] as const) {
    await expectDisabled(radio(page, group, "managed"));
    await expect(rowOf(page, group, "managed")).toContainText("運営の許可が要ります");
    await expect(rowOf(page, group, "managed")).not.toContainText("運営の許可あり");
    await expect(radio(page, group, "byok")).toBeEnabled();
  }
  await expect(usageCard(page)).toContainText("運営マネージド");
  await expect(usageCard(page)).toContainText("0 万トークン");
  await expect(usageCard(page)).toContainText("上限は決まっていません");
  await expect(usageCard(page).locator("progress")).toHaveCount(0);
  await expect(usageCard(page)).not.toContainText("会社の API キー（");
  await expect(usageCard(page)).not.toContainText("% です");
});

test("K2024-UI-006 上限に届いた答え：止まっている訳の帯が出て、押す物は「Bridge に戻す」だけ（従量で続ける道は無い・K-2042）。前に片づけた会社は帯が無く、使用量の箱に止まっている字が残る", async ({
  page,
}) => {
  const reached = used({ ...BASE, default_route: "managed" }, 100 * MAN, 100 * MAN);
  const api = await mock(page, reached);
  await openAt(page, owner.token, PATH);
  await expect(bandOf(page, OVER_TITLE)).toHaveCount(1);
  await expect(page.locator(SEC)).toContainText(
    "今月の上限（100 万トークン）に届いたので、運営マネージドの AI は止まっています",
  );
  await expect(usageCard(page)).toContainText("100 万 / 100 万トークン");
  await expect(usageCard(page)).toContainText(
    "運営マネージドが今月の上限に届いたので、止まっています。使う AI を選び直してください",
  );
  await expect(bandBtn(page, "Bridge に戻す")).toBeEnabled();
  await expect(page.locator(SEC)).not.toContainText("従量");

  api.get = () => ok({ ...reached, overage_acknowledged: true });
  await page.reload();
  await expect(usageCard(page)).toContainText(
    "運営マネージドが今月の上限に届いたので、止まっています。使う AI を選び直してください",
  );
  await expect(bandOf(page, OVER_TITLE)).toHaveCount(0);
  await expect(bandBtn(page, "Bridge に戻す")).toHaveCount(0);
  await expect(page.locator(SEC)).not.toContainText("従量");
  await expect(radio(page, "llm-default", "managed")).toBeChecked();
  expect(api.puts).toHaveLength(0);
  expect(api.acks).toBe(0);
});

test("K2024-UI-007「Bridge に戻す」（上限の帯）：保存（動かす道だけ bridge・PC が閉じているときは今のまま）→ 片づける、の順に 1 回ずつ・帯が消えて Bridge に丸。保存が 503 なら片づける口は呼ばず帯は残る", async ({
  page,
}) => {
  const reached = used({ ...BASE, default_route: "managed", offline_route: "managed" }, 100 * MAN, 100 * MAN);
  const api = await mock(page, reached);
  await openAt(page, owner.token, PATH);
  // 1 回目は保存が落ちる
  const put = api.put;
  api.put = () => fail(503, "E-PAGE-003", { error: "unavailable" });
  await bandBtn(page, "Bridge に戻す").click();
  await expect.poll(() => api.puts.length).toBe(1);
  await expect(toast(page)).toContainText(PAGE_003);
  await expect(bandBtn(page, "Bridge に戻す")).toBeEnabled();
  expect(api.acks).toBe(0);
  await expect(radio(page, "llm-default", "managed")).toBeChecked();

  // 2 回目は通る
  api.put = put;
  await bandBtn(page, "Bridge に戻す").click();
  await expect.poll(() => api.acks).toBe(1);
  await expect.poll(() => api.puts).toHaveLength(2);
  await expect.poll(() => api.puts[1]).toEqual({ default_route: "bridge", offline_route: "managed" });
  await expect.poll(() => api.order).toEqual(["get", "put", "put", "ack"]);
  await expect(newest(page)).toContainText("動かす道を各自の Bridge に戻しました");
  await expect(bandBtn(page, "Bridge に戻す")).toHaveCount(0);
  await expect(radio(page, "llm-default", "bridge")).toBeChecked();
  await expect(radio(page, "llm-offline", "managed")).toBeChecked();
});

test("K2024-UI-008 稼働状況：分身の実行が止まっている間だけ「AI は止まっています」が出る。ふつうの時・稼働状況が読めない時は出さず、頁の中身は出る", async ({
  page,
}) => {
  const api = await mock(page, BASE);
  api.status = () => ({ status: 200, body: { data: runsDown } });
  await openAt(page, owner.token, PATH);
  await expect(page.locator(SEC)).toContainText("AI は止まっています");
  await expect(page.locator(SEC)).toContainText("運営が直しています");
  await expect(radio(page, "llm-default", "bridge")).toBeChecked();

  api.status = () => ({ status: 200, body: { data: NORMAL } });
  await page.reload();
  await expect(radio(page, "llm-default", "bridge")).toBeChecked();
  await expect(page.locator(SEC)).not.toContainText("AI は止まっています");

  api.status = () => fail(503, "E-PAGE-003", { error: "unavailable" });
  await page.reload();
  await expect(radio(page, "llm-default", "bridge")).toBeChecked();
  await expect(card(page, CARDS[3]!)).toBeVisible();
  await expect(page.locator(SEC)).not.toContainText("AI は止まっています");
});

test("K2024-UI-009 読む口が 403 は「この画面を見る権限がありません」で箱は出ない。503 は誤りの形と「もう一度読み込む」で、押すと読み直して中身が出る", async ({
  page,
}) => {
  const api = await mock(page, BASE);
  api.get = () => fail(403, "FORBIDDEN", { error: "forbidden" });
  await openAt(page, owner.token, PATH);
  await expect(page.getByText("この画面を見る権限がありません")).toBeVisible();
  for (const name of CARDS) await expect(card(page, name)).toHaveCount(0);
  await expect(saveBtn(page)).toHaveCount(0);

  api.get = () => fail(503, "E-PAGE-003", { error: "unavailable" });
  await page.reload();
  const again = page.getByRole("button", { name: "もう一度読み込む", exact: true });
  await expect(again).toBeVisible();
  for (const name of CARDS) await expect(card(page, name)).toHaveCount(0);
  const before = api.gets;
  api.get = () => ok(BASE);
  await again.click();
  await expect(radio(page, "llm-default", "bridge")).toBeChecked();
  await expect.poll(() => api.gets).toBe(before + 1);
});

test("K2024-UI-010 道が 4 つ・提供者が 4 つの答え：丸が 4 つ・キーの行が 4 つ、答えの字と順で出る（画面に並びを持たない）", async ({
  page,
}) => {
  const wide: Answer = {
    ...BASE,
    routes: [
      BASE.routes[0]!,
      BASE.routes[1]!,
      {
        key: "local",
        label: "社内のサーバー",
        note: "会社が持つサーバーで動きます。",
        selectable: true,
        reason: null,
        needs_allow: false,
        member_side: false,
      },
      BASE.routes[2]!,
    ],
    keys: [BASE.keys[0]!, keyNone("mistral", "Mistral"), BASE.keys[1]!, BASE.keys[2]!],
    usage: {
      ...BASE.usage,
      byok: [...BASE.usage.byok, { provider: "mistral", label: "Mistral", tokens: 3 * MAN }],
    },
  };
  const api = await mock(page, wide);
  await openAt(page, owner.token, PATH);
  const values = () =>
    page
      .locator(`${SEC} input[type="radio"][name="llm-default"]`)
      .evaluateAll((els) => els.map((e) => (e as HTMLInputElement).value));
  await expect.poll(values).toEqual(["bridge", "byok", "local", "managed"]);
  await expect(rowOf(page, "llm-default", "local")).toContainText("社内のサーバー");
  await expect(rowOf(page, "llm-default", "local")).toContainText("会社が持つサーバーで動きます。");
  await expect(keysCard(page).locator(".k-set-row")).toHaveCount(4);
  await expect(keysCard(page).locator(".k-set-row").nth(1)).toContainText("Mistral");
  await expect(keyAct(page, "Mistral", "預ける")).toBeEnabled();
  await expect(usageCard(page)).toContainText("会社の API キー（Mistral）");
  await expect(usageCard(page)).toContainText("3 万トークン");
  // 足された道を選んで保存できる
  await radio(page, "llm-default", "local").check();
  await expect(card(page, CARDS[0]!)).not.toContainText(MEMBER_NOTE);
  await saveBtn(page).click();
  await expect.poll(() => api.puts.length).toBe(1);
  await expect.poll(() => api.puts[0]).toEqual({ default_route: "local", offline_route: "wait" });
});

for (const width of [375, 768, 1440]) {
  test(`K2024-UI-011 幅 ${width}：2 つの帯が出る答えでも横にはみ出さない・h1 は 1 つ・4 つの箱の題が見える`, async ({
    page,
  }) => {
    await mock(page, used(withKey(BASE, invalidKey("anthropic", "Anthropic")), 100 * MAN, 100 * MAN));
    await openAt(page, owner.token, PATH, width);
    for (const name of CARDS) await expect(card(page, name)).toBeVisible();
    await expect(page.locator(SEC)).toContainText(KEY_TITLE);
    await expect(page.locator(SEC)).toContainText(OVER_TITLE);
    await expect(page.locator("h1")).toHaveCount(1);
    expect(await overflowX(page)).toBeLessThanOrEqual(0);
  });
}

test("K2024-MK-001 下絵（default・key）は今までどおり：3 つの丸とも押せる・札「運営の許可あり」・「保存する」で知らせ・key は小窓が開いていて欄が空でも「確かめて預ける」で知らせ・AI の動かし方の口を呼ばない", async ({
  page,
}) => {
  const api = await mock(page, BASE);
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(`${MOCK}?state=default`);
  for (const value of ["bridge", "company-key", "managed"])
    await expect(page.locator(`${SEC} input[name="llm-default"][value="${value}"]`)).toBeEnabled();
  await expect(page.locator(SEC)).toContainText("運営の許可あり");
  await expect(page.locator(SEC)).not.toContainText("運営の許可が要ります");
  await expect(page.locator(SEC)).toContainText("62 万 / 100 万トークン");
  await page.locator(`${SEC} input[name="llm-default"][value="managed"]`).check();
  await saveBtn(page).click();
  await expect(toast(page)).toContainText("AI の動かし方を保存しました");

  await page.goto(`${MOCK}?state=key`);
  const dlg = page.getByRole("dialog", { name: "会社の API キーを預ける" });
  await expect(dlg).toBeVisible();
  await expect(dlg).toContainText("Anthropic");
  const deposit = dlg.getByRole("button", { name: "確かめて預ける", exact: true });
  await expect(deposit).toBeEnabled();
  await deposit.click();
  await expect(newest(page)).toContainText("Anthropic のキーを預けました");
  await expect(dlg).toHaveCount(0);

  expect(api.gets).toBe(0);
  expect(api.puts).toHaveLength(0);
  expect(api.acks).toBe(0);
  expect(api.keyPuts).toHaveLength(0);
});
