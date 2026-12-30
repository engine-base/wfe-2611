// K-767「画面：チケットを作る画面の右の AI との会話（会話の欄・送る／止める・書きながら・作業中の 1 行・言うたびに欄の今の中身を渡した印・PC がまだ・スマホも同じボタンで全画面）と、作った後に会話をチケットへ移す」の画面の試験（実 Chrome・実装より先に積む）。
//   K-2062 から、会話は外枠の右のパネル（aside#k-ai-dock）の中に出る。
//   正のモック：/dev/mock/f5 の create-talk-empty・create-talk-thinking・create-talk-writing・create-talk-edited・create-talk-error・create-talk-nopc・
//   create-talk-mobile・create-talk-mobile-form・tk-talk-from-create（代表 OK：2026-11-23・D-153.17・D-153.35・D-153.36）。案のカード（create-talk-proposal ほか）は K-777。
//   作る画面は段 5 の K-442（tests/k/create-mock.ts の mockCreate）。会話の口は create-talk-mock.ts の mockCreateTalk。「見たもの」は出さない（D-153.34）。
//   固定の待ちは使わない。name は { exact: true }。テストはチケットを作る人が書き、実装する人は変えない（D-128.125）
//   K-2060・D-208：会話の並びと書く欄を、どの場所でも同じ 1 つの部品 AiTalk（.k-aitalk）に替えたので、探す所と、返事を書式つきで出す所を新しい形に直した。
//     使えない働きは出さない（D-208.5）ので、話せない間の例は「押せない形」でなく「出ない」を見る
import { expect, test, type Browser, type Page } from "@playwright/test";
import { fillRequired, openCreate } from "./create-mock";
import {
  AI_LINE,
  CT_SAY,
  DCONV,
  JOB,
  ME_LINE,
  NEW_ID,
  chatBox,
  chatSend,
  chatSide,
  draftView,
  howAi,
  mockCreateTalk,
  working,
} from "./create-talk-mock";
import { err, msg, overflowX, WIDTHS_ALL } from "./room-mock";
import { at, msgOf } from "./talk-mock";
import { MATCH_WIDTHS, matchMock } from "./stage2-match";
import type { FidelityPair } from "../../../../scripts/ci/fidelity_compare.mjs";
import { expectDisabled } from "../_lib/hydrated";
import { expectArrived } from "../_lib/arrive";
import { dock, dockAiTab, dockClose, dockTrigger } from "../_lib/dock";

const titleBox = (p: Page) => p.getByRole("textbox", { name: /^題名/ });
const openTalk = async (p: Page, w = 1440) => {
  await openCreate(p, w);
  await howAi(p).click();
  await expect(chatSide(p)).toBeVisible();
};
/** 会話の行（人の言葉・AI の返事・案のカード。日付・作業中・知らせは数えない） */
const bubbles = (p: Page) =>
  chatSide(p).locator('.k-aitalk-rows > li:is([data-kind="me"], [data-kind="ai"], [data-kind="card"])');
const startTitle = (p: Page) => chatSide(p).locator(".k-aitalk-start-box h2");
const picks = (p: Page) => chatSide(p).getByRole("list", { name: "話しかける例", exact: true });
// 試験の準備を下絵 create-talk-edited のデータに合わせる（下絵の作り手の EDITED と同じ題名・本文・確認項目 3 つを欄に打つ。期待は変えない）
const EDITED_TITLE = "セイコー様へ 12 月分の作業報告書を 12/26 までに送る";
const EDITED_BODY = [
  "11 月分と同じ形で、12 月分の作業報告書を作ります。",
  "できたら PDF にして、セイコー商事の山田様と鈴木さんにメールで送ってください。12/26 までに送ります。",
];
const EDITED_CHECKS = ["作業時間の合計が稼働記録と同じ", "宛名が山田様になっている", "12/26 までに送っている"];
const typeEdited = async (p: Page) => {
  await titleBox(p).fill(EDITED_TITLE);
  await p.getByRole("button", { name: "ひな形を消す", exact: true }).click();
  await p.getByRole("textbox", { name: "本文", exact: true }).click();
  await p.keyboard.type(EDITED_BODY[0]!);
  await p.keyboard.press("Enter");
  await p.keyboard.type(EDITED_BODY[1]!);
  for (const c of EDITED_CHECKS) {
    await p.getByRole("button", { name: "＋ 確認項目を足す" }).click();
    const dlg = p.getByRole("dialog");
    await dlg.getByRole("textbox").fill(c);
    await dlg.getByRole("button", { name: /足す$/ }).click();
    await expect(dlg).toHaveCount(0);
  }
};

test("K767-UI-001 入口：作り方の「AI と話して作る」が押せる形になり、押すと右のパネル（頭「高本のAI」）の中に作る会話（「何を作りたいか、話しかけてください」と例・札「作りかけのチケット」）が開き、道に how=ai が付く。会話の口はまだ呼ばない", async ({
  page,
}) => {
  const t = await mockCreateTalk(page);
  await openCreate(page);
  await expect(howAi(page)).not.toHaveAttribute("aria-disabled", "true");
  await howAi(page).click();
  await expect(howAi(page)).toHaveAttribute("aria-current", "true");
  // K-2062：会話は外枠の右のパネルの中。題はパネルの頭の見出し h2
  await expect(dock(page).getByRole("region", { name: "AI との会話", exact: true })).toBeVisible();
  await expect(dock(page).locator(".k-dock-head h2")).toHaveText("高本のAI");
  await expect(chatSide(page).locator(".k-aitalk-seeing")).toContainText("作りかけのチケット");
  await expect
    .poll(async () => (await startTitle(page).textContent())?.replace(/⁠/g, ""))
    .toBe("何を作りたいか、話しかけてください");
  // 例は、通った下見 v107-gray の作る画面と同じ 2 つ（K-2060）
  await expect(picks(page).getByRole("button")).toHaveText(["請求書を送る仕事を作りたい", "来週の打合せの準備"]);
  await expectArrived(page, /[?&]how=ai/);
  expect(t.starts).toBe(0);
});

test("K767-UI-002 はじめの一言：書いて［送る］で、会話を始める口 1 回 → 言う口 1 回（体は text・その時の欄の中身 draft { title, body, checks }・edited は空）", async ({
  page,
}) => {
  const t = await mockCreateTalk(page);
  await openTalk(page);
  await chatBox(page).fill(CT_SAY);
  await chatSend(page).click();
  await expect.poll(() => t.says.length).toBe(1);
  await expect.poll(() => t.starts).toBe(1);
  await expect.poll(() => t.says[0]?.id).toBe(DCONV);
  await expect
    .poll(() => t.says[0]?.body)
    .toEqual({ text: CT_SAY, draft: { title: "", body: "", checks: [] }, edited: [] });
  await expect(chatBox(page)).toHaveValue("");
});

test("K767-UI-003 例を押す：話しかける例のボタンを押すと、その字で始めて言う（欄の中身も付ける）", async ({ page }) => {
  const t = await mockCreateTalk(page);
  await openTalk(page);
  await picks(page).getByRole("button").first().click();
  await expect.poll(() => t.says.length).toBe(1);
  await expect.poll(() => t.says[0]?.body["text"]).toBe("請求書を送る仕事を作りたい");
});

test("K767-UI-004 欄の今の中身を渡す：人が題名を書いてから言うと draft.title にその字・前に AI に渡した後で直した欄は edited に入り、人の言葉の上に「題名（直した）を AI に渡しました」の印", async ({
  page,
}) => {
  const t = await mockCreateTalk(page);
  // 1 回目の答えは AI が作業を終えた形で返す（作業中のままだと［送る］が［止める］に替わり 2 回目を言えない。2 回目を言う前の形をそろえる）
  t.on.view = () => ({
    status: 200,
    body: {
      data: draftView({
        messages:
          t.says.length >= 2
            ? [ME_LINE({ text: "これで足りる？" }), ME_LINE({ text: "期限も入れた", passed: ["title"] })]
            : t.says.length === 1
              ? [ME_LINE({ text: "これで足りる？" })]
              : [],
      }),
    },
  });
  await openTalk(page);
  await titleBox(page).fill("来週の定例の議事録をまとめる");
  await chatBox(page).fill("これで足りる？");
  await chatSend(page).click();
  await expect.poll(() => t.says.length).toBe(1);
  await expect
    .poll(() => (t.says[0]?.body["draft"] as Record<string, unknown>)["title"])
    .toBe("来週の定例の議事録をまとめる");
  await titleBox(page).fill("来週の定例の議事録を 12/03 までにまとめる");
  await chatBox(page).fill("期限も入れた");
  await chatSend(page).click();
  await expect.poll(() => t.says.length).toBe(2);
  await expect.poll(() => t.says[1]?.body["edited"]).toEqual(["title"]);
  await expect(chatSide(page).locator(".k-aitalk-above").last()).toHaveText("題名（直した）を AI に渡しました");
});

test("K767-UI-005 作業中・書きながら・止める：work が在れば作業中の 1 行（考えています…）。［止める］で止める口に 1 回・読み直して partial が在れば書きながらの返事の印", async ({
  page,
}) => {
  const t = await mockCreateTalk(page);
  t.on.view = () => ({
    status: 200,
    body: {
      data: draftView({
        messages: [ME_LINE()],
        running_job_id: JOB,
        work: working({ status: "考えています…（EG-098 11 月分を見ています）" }),
      }),
    },
  });
  await openTalk(page);
  await chatBox(page).fill(CT_SAY);
  await chatSend(page).click();
  await expect(chatSide(page).locator(".k-aitalk-work-text")).toHaveText("考えています…（EG-098 11 月分を見ています）");
  t.on.view = () => ({
    status: 200,
    body: {
      data: draftView({
        messages: [ME_LINE()],
        running_job_id: JOB,
        work: working({ partial: "11 月分のチケットを見ました。", stopping: true }),
      }),
    },
  });
  await chatSide(page).locator(".k-aitalk-box").getByRole("button", { name: "止める", exact: true }).click();
  await expect.poll(() => t.stops).toBe(1);
  await expect(chatSide(page).locator(".k-aitalk-reply[data-live]")).toHaveCount(1);
});

test("K767-UI-006 AI の返事：書式つきで出し、「見たもの」の 1 行は出さない（D-153.34）。動く HTML は消す（K-2060）", async ({
  page,
}) => {
  const t = await mockCreateTalk(page);
  t.on.view = () => ({
    status: 200,
    body: { data: draftView({ messages: [ME_LINE(), AI_LINE('**案**を作りました<script>alert("x")</script>')] }) },
  });
  await openTalk(page);
  await chatBox(page).fill(CT_SAY);
  await chatSend(page).click();
  await expect(bubbles(page)).toHaveCount(2);
  await expect(chatSide(page).locator(".k-room-took")).toHaveCount(0);
  await expect(bubbles(page).nth(1).locator("strong")).toHaveText("案");
  await expect(bubbles(page).nth(1).locator(".k-aitalk-reply")).toHaveText("案を作りました");
  await expect(chatSide(page).locator("script")).toHaveCount(0);
});

test("K767-UI-007 言う口の断り：503 は「答えを返せませんでした」の帯（字は書く欄に残り吹き出しは出さない）・409 E-TALK-012 は書く欄の注（書けるまま）・409 E-TALK-060 は PC の案内で書く欄は書けない形。左の欄の中身は消えない", async ({
  page,
}) => {
  const t = await mockCreateTalk(page);
  await openTalk(page);
  await titleBox(page).fill("来週の定例の議事録をまとめる");
  t.on.say = () => err(503, "E-PAGE-003");
  await chatBox(page).fill(CT_SAY);
  await chatSend(page).click();
  await expect(chatSide(page)).toContainText("答えを返せませんでした");
  await expect(chatSide(page)).toContainText("もう一度送れます。左の欄に書いた物は消えていません");
  await expect(chatBox(page)).toHaveValue(CT_SAY);
  await expect(bubbles(page)).toHaveCount(0);
  t.on.say = () => err(409, "E-TALK-012");
  await chatSend(page).click();
  await expect(chatSide(page)).toContainText(msg("E-TALK-012").split("。")[0]!);
  await expect(chatBox(page)).toBeEnabled();
  t.on.say = () => err(409, "E-TALK-060");
  await chatSend(page).click();
  await expect(chatSide(page).locator(".k-room-pc")).toContainText("PC がまだつながっていません");
  await expectDisabled(chatBox(page));
  await expect(titleBox(page)).toHaveValue("来週の定例の議事録をまとめる");
});

test("K767-UI-008 始める口の断り：403 E-TALK-062 なら会話を作らず正本の文と書けない形・409 E-TALK-061（作る画面の会話でない）は正本の文と［新しく話す］で始め直せる", async ({
  page,
}) => {
  const t = await mockCreateTalk(page);
  t.on.start = () => err(403, "E-TALK-062");
  await openTalk(page);
  await chatBox(page).fill(CT_SAY);
  await chatSend(page).click();
  await expect(chatSide(page)).toContainText(msg("E-TALK-062"));
  expect(t.says.length).toBe(0);
  t.on.start = () => ({ status: 201, body: { data: { id: DCONV } } });
  t.on.say = () => err(409, "E-TALK-061");
  await page.reload();
  await chatBox(page).fill(CT_SAY);
  await chatSend(page).click();
  await expect(chatSide(page)).toContainText(msg("E-TALK-061"));
  await chatSide(page).getByRole("button", { name: "新しく話す", exact: true }).click();
  t.on.say = () => ({ status: 201, body: { data: { id: "x", conversation_id: DCONV, job_id: JOB } } });
  await chatBox(page).fill(CT_SAY);
  await chatSend(page).click();
  await expect.poll(() => t.starts).toBe(3);
});

test("K767-UI-009 PC がまだ：pc が none なら「PC をつなぐと、AI と話して作れます」「それまでは、左の欄に自分で書いて作れます」・例は出ない・書く欄は書けない（左の欄はそのまま使える）", async ({
  page,
}) => {
  await mockCreateTalk(page, { pc: "none" });
  await openTalk(page);
  await expect
    .poll(async () => (await startTitle(page).textContent())?.replace(/⁠/g, ""))
    .toBe("PC をつなぐと、AI と話して作れます");
  await expect(chatSide(page)).toContainText("それまでは、左の欄に自分で書いて作れます");
  // K2058-UI-001：［PC をつなぐ］は PC の設定へ行ける
  await expect(chatSide(page).getByRole("link", { name: /PC をつなぐ/ })).toHaveAttribute("href", "/setup/bridge");
  await expectDisabled(chatBox(page));
  await expect(picks(page)).toHaveCount(0);
  await titleBox(page).fill("自分で書く");
  await expect(titleBox(page)).toHaveValue("自分で書く");
});

test("K767-UI-010 作った後：会話があれば、作る口の 201 の直後に会話を移す口（{ ticket_id }）に 1 回。答えの conversation_id の会話を右のパネルで開く形（/tickets/<id>?ai=1）へ移る", async ({
  page,
}) => {
  const t = await mockCreateTalk(page);
  await openTalk(page);
  await chatBox(page).fill(CT_SAY);
  await chatSend(page).click();
  await expect.poll(() => t.says.length).toBe(1);
  await fillRequired(page, "セイコー様へ 12 月分の作業報告書を送る");
  await page.getByRole("button", { name: "作る", exact: true }).click();
  await expect.poll(() => t.adopts).toEqual([{ id: DCONV, body: { ticket_id: NEW_ID } }]);
  await expectArrived(page, new RegExp(`/tickets/${NEW_ID}\\?ai=1`));
});

test("K767-UI-011 会話が無いまま作った：会話を移す口は呼ばず、今までどおり詳細へ（?ai は付けない）", async ({
  page,
}) => {
  const t = await mockCreateTalk(page);
  await openTalk(page);
  await fillRequired(page, "自分で書いた");
  await page.getByRole("button", { name: "作る", exact: true }).click();
  await expectArrived(page, new RegExp(`/tickets/${NEW_ID}$`));
  expect(t.adopts.length).toBe(0);
});

test("K767-UI-012 移す口の失敗：403・404・409（081・082）・503 なら、チケットの詳細を ?ai=1&adopt=failed で開き、右のパネルの AI のタブの上に「作る時の会話をこのチケットに移せませんでした。作る画面の会話は残っています」（作ったチケットは在る）", async ({
  page,
}) => {
  const t = await mockCreateTalk(page);
  t.on.adopt = () => err(503, "E-PAGE-003");
  await openTalk(page);
  await chatBox(page).fill(CT_SAY);
  await chatSend(page).click();
  await expect.poll(() => t.says.length).toBe(1);
  await fillRequired(page, "セイコー様へ 12 月分の作業報告書を送る");
  await page.getByRole("button", { name: "作る", exact: true }).click();
  await expectArrived(page, new RegExp(`/tickets/${NEW_ID}\\?ai=1&adopt=failed`));
  await expect(page.getByRole("region", { name: "AI と話す", exact: true })).toContainText(
    "作る時の会話をこのチケットに移せませんでした。作る画面の会話は残っています",
  );
});

test("K767-UI-013 二度押し：［送る］の答えを待つ間は処理中で、二度押しでも始める口・言う口は 1 回ずつ", async ({
  page,
}) => {
  const t = await mockCreateTalk(page);
  await openTalk(page);
  await chatBox(page).fill(CT_SAY);
  const open = t.hold();
  await chatSend(page).click();
  await chatSend(page).click({ force: true });
  open();
  await expect.poll(() => t.says.length).toBe(1);
  await expect.poll(() => t.starts).toBe(1);
});

test("K767-UI-023 読みの順番：流れが使えず 2 回読んだ時、先に頼んだ読みの答えが後から届いても、もう出ている AI の返事は消えない", async ({
  page,
}) => {
  const t = await mockCreateTalk(page);
  t.on.stream = () => null;
  let reads = 0;
  let old = false;
  let release = (): void => undefined;
  const late = new Promise<void>((done) => (release = done));
  // 1 回目の読みの答えだけを止めておく。止めている間に言う口と 2 回目の読みが終わる
  await page.route(
    (u) => u.pathname === `/api/v1/conversations/${DCONV}`,
    async (route) => {
      if (route.request().method() !== "GET" || ++reads > 1) return route.fallback();
      await late;
      old = true;
      return route.fallback();
    },
  );
  await page.route(/\/api\/v1\/ticket_draft_conversations\/[^/]+\/messages$/, async (route) => {
    if (route.request().method() === "POST") await expect.poll(() => reads).toBe(1);
    return route.fallback();
  });
  t.on.view = () => {
    const messages = old ? [] : [ME_LINE({ text: CT_SAY }), AI_LINE("案を作りました")];
    old = false;
    return { status: 200, body: { data: draftView({ messages }) } };
  };
  await openTalk(page);
  await chatBox(page).fill(CT_SAY);
  await chatSend(page).click();
  await expect(bubbles(page)).toHaveCount(2);
  const arrived = page.waitForEvent("requestfinished", (r) => new URL(r.url()).pathname.endsWith(DCONV));
  release();
  await arrived;
  await chatBox(page).fill("次の言葉");
  await expect(chatBox(page)).toHaveValue("次の言葉");
  await expect(bubbles(page)).toHaveCount(2);
});

test("K767-UI-014 スマホ（375）：作り方の［AI と話して作る］を押すと道に how=ai が付き、会話が入った右のパネルが画面の幅いっぱいに出る。「閉じる」で欄の画面に戻り how=ai が外れる", async ({
  page,
}) => {
  await mockCreateTalk(page);
  await openCreate(page, 375);
  await expect(titleBox(page)).toBeVisible();
  await expect(dock(page)).toBeHidden();
  await howAi(page).click();
  await expect(chatSide(page)).toBeVisible();
  const b = (await dock(page).boundingBox())!;
  expect([Math.round(b.x), Math.round(b.width)]).toEqual([0, 375]);
  await expect(page.locator("main#k-main")).toHaveAttribute("inert");
  await expectArrived(page, /[?&]how=ai/);
  await dockClose(page).click();
  await expect(dock(page)).toBeHidden();
  await expect(page.locator("main#k-main")).not.toHaveAttribute("inert");
  await expect(page).not.toHaveURL(/how=ai/);
  await expect(dockTrigger(page)).toBeFocused();
});

test("K767-UI-015 幅 320・375・768・1024・1440 で会話を開いても横溢れ 0・1440 では欄と会話が横に並ぶ", async ({
  page,
}) => {
  await mockCreateTalk(page);
  for (const w of WIDTHS_ALL) {
    await openCreate(page, w);
    await howAi(page).click();
    await expect(chatSide(page)).toBeVisible();
    expect(await overflowX(page), `幅 ${w}`).toBeLessThanOrEqual(0);
  }
  await openTalk(page, 1440);
  const f = (await titleBox(page).boundingBox())!;
  const c = (await chatSide(page).boundingBox())!;
  expect(c.x).toBeGreaterThan(f.x + f.width - 1);
});

test("K767-UI-016 守り：会話を開くだけでは始める口・言う口 0・作る口は今の 1 本のまま・本人の Bridge に飛ばない", async ({
  page,
}) => {
  const t = await mockCreateTalk(page);
  let bridge = 0;
  await page.route(/127\.0\.0\.1:38617/, (r) => {
    bridge++;
    return r.fulfill({ status: 404, body: "" });
  });
  await openTalk(page);
  expect(t.starts + t.says.length + t.adopts.length).toBe(0);
  expect(t.create.creates.length).toBe(0);
  expect(bridge).toBe(0);
});

test("K767-UI-022 言う口の 403（作る権限を外された直後・D-153.35）：会話の欄の上に正本 E-TALK-062 の文・書く欄は書けず、例は出ない・左の欄は書ける", async ({
  page,
}) => {
  const t = await mockCreateTalk(page);
  await openTalk(page);
  t.on.say = () => err(403, "E-TALK-062");
  await chatBox(page).fill(CT_SAY);
  await chatSend(page).click();
  await expect(chatSide(page)).toContainText(msg("E-TALK-062"));
  await expectDisabled(chatBox(page));
  await expect(picks(page)).toHaveCount(0);
  await titleBox(page).fill("自分で書く");
  await expect(titleBox(page)).toHaveValue("自分で書く");
});

const TEXT = ["font-size", "font-weight", "color", "line-height", "texts"];
const CTRL = ["width", "height", "font-size", "color", "background-color", "border-top-color", "opacity", "texts"];
const p = (role: string, sel: string, props: string[]): FidelityPair => ({
  name: role,
  role,
  canvas: sel,
  app: sel,
  props,
});
// K-2062：会話は欄の横の格子から外枠の右のパネル（幅 380）へ移った。この下絵（create-talk-）は前の置き場所のままなので、置き場所（位置・幅・高さ）は
//   K767-UI-021 が新しい下絵 v107-dock-create と比べ、ここは中身（字・色・角・枠）だけを比べる。頭の帯（.k-room-cc-bar）とスマホの入口（.k-room-cf-ask）は無くなった
const LOOK = ["background-color", "border-top-color", "border-top-left-radius"];
const CC_PAIRS: FidelityPair[] = [
  p("cc-aside", ".k-room-cc .k-aitalk-head", TEXT),
  p("empty", ".k-room-cc .k-aitalk-start-box", [...LOOK, "texts"]),
  p("starters", ".k-room-cc .k-aitalk-start-box ul", ["texts"]),
  p("bubble-me", ".k-room-cc .k-aitalk-bubble", LOOK),
  p("bubble-ai", ".k-room-cc .k-aitalk-reply", ["background-color"]),
  p("passed", ".k-room-cc .k-aitalk-above", ["font-size", "color", "texts"]),
  p("took", ".k-room-cc .k-room-took", ["texts"]),
  p("work", ".k-room-cc .k-aitalk-work-text", TEXT),
  p("callout", ".k-room-cc .k-callout", [...LOOK, "texts"]),
  p("pc", ".k-room-cc .k-room-pc", LOOK),
  p("composer", ".k-room-cc .k-aitalk-box", LOOK),
  p("send", ".k-room-cc .k-aitalk-send", CTRL),
];
// 注：左の欄は段 5 の K-442 の作る面の物で、下絵の CreateFormView（見本の値）と中身の字が違うので比べない（会話の側の役だけを比べる）。
//   下絵の「見たもの」（D-153.34）・AI の返事の中の箇条は K-755 が下絵の側を直す。比べない役は無い
const SKIP: string[] = [];
/** 会話を 1 度画面に出してから頁の頭へ戻す。画面の外の行は高さが見込みの値（content-visibility）なので、出すまで会話の中の位置が決まらない */
const seeChat = async (pg: Page): Promise<void> => {
  await pg.evaluate(async () => {
    const frame = () => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
    const chat = document.querySelector(".k-room-cc");
    chat?.scrollIntoView({ block: "end" });
    await frame();
    // 会話の中の行も、上から下まで 1 度ずつ描かせてから、いちばん下に置く
    const flow = chat?.querySelector(".k-aitalk-flow");
    for (const li of flow?.querySelectorAll("li") ?? []) {
      li.scrollIntoView({ block: "nearest" });
      await frame();
    }
    flow?.scrollTo(0, flow.scrollHeight);
    await frame();
    window.scrollTo(0, 0);
    document.querySelector(".k-main")?.scrollTo(0, 0);
    await frame();
  });
};
async function match(
  browser: Browser,
  id: string,
  drive: (pg: Page, w: number) => Promise<void>,
  widths: readonly number[] = MATCH_WIDTHS,
) {
  const bad: string[] = [];
  for (const w of widths) {
    // 試験の準備：openCreate は窓の高さを 900 にする。下絵を開いた窓と同じ高さ（stage2-match の vp・375 は 812）に戻してから比べる（期待は変えない）
    const vh = w === 375 ? 812 : 900;
    const r = await matchMock(
      browser,
      id,
      w,
      async (pg) => {
        await drive(pg, w);
        // 本文の欄（あとから読む編集の部品）が描き終わってから比べる（描く前は空の箱で、会話の箱の位置が上にずれる）
        await expect(pg.locator("form .k-f4d-doc").first().locator(":scope > *").first()).toBeAttached();
        await pg.setViewportSize({ width: w, height: vh });
        // K-2060：会話の列は巻いても画面に残る（sticky）。欄を打つ・［送る］を押す間に頁が巻くと上下の位置が変わるので、下絵と同じ「頁の頭」に戻してから比べる
        await seeChat(pg);
      },
      {
        pairs: CC_PAIRS,
        base: "/dev/mock/f5",
        skip: SKIP,
        // ［送る］の後は書く欄に焦点が残る（枠が濃い）。下絵は焦点の無い形なので外して比べる
        blur: true,
        // 下絵の左の欄も本番と同じ本文の部品（あとから読む編集の部品・K-1460 の作る面）。本番の側と同じく描き終わってから比べる
        mockReady: async (pg) => {
          await expect(pg.locator("form .k-f4d-doc").first().locator(":scope > *").first()).toBeAttached();
          await seeChat(pg);
        },
      },
    );
    bad.push(...r.bad);
  }
  expect(bad, bad.join("\n")).toEqual([]);
}
const sayOnce = async (pg: Page, w: number, view: Record<string, unknown>, before?: (pg: Page) => Promise<void>) => {
  const t = await mockCreateTalk(pg);
  t.on.view = () => ({ status: 200, body: { data: draftView(view) } });
  await openCreate(pg, w);
  await before?.(pg);
  await howAi(pg).click();
  await expect(chatSide(pg)).toBeVisible();
  await chatBox(pg).fill(CT_SAY);
  await chatSend(pg).click();
};

test("K767-UI-017 下絵との突き合わせ：create-talk-empty・create-talk-nopc（PC がまだ）", async ({ browser }) => {
  await match(
    browser,
    "create-talk-empty",
    async (pg, w) => {
      await mockCreateTalk(pg);
      await openTalk(pg, w);
    },
    [768, 1440],
  );
  await match(
    browser,
    "create-talk-nopc",
    async (pg, w) => {
      await mockCreateTalk(pg, { pc: "none" });
      await openTalk(pg, w);
    },
    [768, 1440],
  );
});
test("K767-UI-018 下絵との突き合わせ：create-talk-thinking・create-talk-writing・create-talk-error", async ({
  browser,
}) => {
  await match(
    browser,
    "create-talk-thinking",
    async (pg, w) => {
      await sayOnce(pg, w, {
        messages: [ME_LINE()],
        running_job_id: JOB,
        work: working({ status: "考えています…（EG-098 11 月分を見ています）" }),
      });
      // 揺れの類 ①（届く前に読む）：答えが画面に出るまで待ってから下絵と比べる
      await expect(pg.locator(".k-room-cc .k-aitalk-work")).toBeVisible();
    },
    [768, 1440],
  );
  await match(
    browser,
    "create-talk-writing",
    async (pg, w) => {
      await sayOnce(pg, w, {
        messages: [ME_LINE()],
        running_job_id: JOB,
        work: working({
          partial:
            "11 月分のチケットを見ました。同じ形なら、題名は「セイコー様へ 12 月分の作業報告書を送る」、本文には",
        }),
      });
      // 揺れの類 ①（届く前に読む）：書きかけの答え（partial は書いている行・作業中の行は出ない）が届くまで待ってから下絵と比べる（字は下絵 CT_WRITING と同じ）
      await expect(pg.locator(".k-room-cc .k-aitalk-reply")).toContainText("11 月分のチケットを見ました");
    },
    [768, 1440],
  );
  await match(
    browser,
    "create-talk-error",
    async (pg, w) => {
      const t = await mockCreateTalk(pg);
      t.on.say = () => err(503, "E-PAGE-003");
      await openTalk(pg, w);
      await chatBox(pg).fill(CT_SAY);
      await chatSend(pg).click();
      // 揺れの類 ①（届く前に読む）：503 の答えの知らせが出るまで待ってから下絵と比べる
      await expect(pg.locator(".k-room-cc .k-callout")).toBeVisible();
    },
    [768, 1440],
  );
});
test("K767-UI-019 下絵との突き合わせ：create-talk-edited（直した欄を渡した印・会話の並びを下絵と同じにする）", async ({
  browser,
}) => {
  const prop = msgOf({
    who: "ai",
    at: at(0, "10:40"),
    text: "",
    proposal: {
      title: "セイコー様へ 12 月分の作業報告書を送る",
      // 案の本文は下絵 create-talk-edited と同じ（room-data の ITEMS_NEW。前は「…」で、案の行の高さが下絵と 18px 違った）
      body: "11 月分と同じ形で 12 月分の作業報告書を作り、PDF で山田様にメールで送る",
      checks: ["作業時間の合計が稼働記録と同じ", "宛名が山田様になっている", "12/26 までに送っている"],
    },
  });
  await match(
    browser,
    "create-talk-edited",
    async (pg, w) => {
      await sayOnce(
        pg,
        w,
        {
          messages: [
            ME_LINE(),
            AI_LINE(
              "11 月分のチケットを見て案を作りました。欄に入れる物を選んでください。期限は 12/26（金）にしています。",
            ),
            prop,
            AI_LINE("左の欄に入れました。足りない物はありますか？ 例えば、山田様のほかに送る人がいれば足します。"),
            ME_LINE({ text: "鈴木さんにも送るので、確認項目にも入れて", passed: ["title", "body"] }),
            AI_LINE(
              "直した題名の「12/26 までに」と、本文の「鈴木さん」を踏まえました。確認項目に「鈴木さんにも送っている」を足す案です。",
            ),
          ],
        },
        // 幅 768 は開いたパネルが欄に重なるので、欄は会話を開く前に打つ
        typeEdited,
      );
      // 揺れの類 ①（届く前に読む）：答えの会話の行が届くまで待つ（下絵 CT_EDITED の会話の行は 6 行：人・AI・案・AI・人・AI）
      await expect(bubbles(pg)).toHaveCount(6);
    },
    [768, 1440],
  );
});
test("K767-UI-020 下絵との突き合わせ：create-talk-mobile（375 の会話の全画面・人・AI・案の行の字と色）", async ({
  browser,
}) => {
  const prop = msgOf({
    who: "ai",
    at: at(0, "10:40"),
    text: "",
    // 案の中身は下絵 create-talk-mobile と同じ（本文の先頭・確認項目 3 件。前は 1 件で案の行の高さが下絵と違った）
    proposal: {
      title: "セイコー様へ 12 月分の作業報告書を送る",
      body: "11 月分と同じ形で 12 月分の作業報告書を作り、PDF で山田様にメールで送る",
      checks: ["作業時間の合計が稼働記録と同じ", "宛名が山田様になっている", "12/26 までに送っている"],
    },
  });
  await match(
    browser,
    "create-talk-mobile",
    async (pg, w) => {
      const t = await mockCreateTalk(pg);
      t.on.view = () => ({
        status: 200,
        body: {
          data: draftView({
            messages: [
              ME_LINE(),
              AI_LINE(
                "11 月分のチケットを見て案を作りました。欄に入れる物を選んでください。期限は 12/26（金）にしています。",
              ),
              prop,
            ],
          }),
        },
      });
      await openCreate(pg, w);
      await howAi(pg).click();
      await chatBox(pg).fill(CT_SAY);
      await chatSend(pg).click();
      await expect(bubbles(pg)).toHaveCount(3);
    },
    [375],
  );
});
/** 右のパネルの枠と会話の置き場所（下絵 v107-dock-create と本番は同じ部品。見本の会話の字と使える働きは下絵だけの物なので比べない） */
const D = "#k-ai-dock";
const DOCK_BOX = ["width", "height", "x", "y"];
const DOCK_PAIRS: FidelityPair[] = [
  p("dock", D, [...DOCK_BOX, "background-color", "border-left-width", "border-left-color"]),
  p("head", `${D} .k-dock-head`, [...DOCK_BOX, "border-bottom-width", "border-bottom-color"]),
  p("title", `${D} .k-dock-head > h2`, ["x", "y", ...TEXT]),
  {
    ...p("talk", "", ["x", "y", "width"]),
    canvas: `${D} .k-dock-body:not([hidden]) .k-aitalk`,
    app: `${D} .k-dock-body:not([hidden]) .k-room-cc > .k-aitalk`,
  },
  {
    ...p("seeing", "", ["x", "font-size", "color", "background-color"]),
    canvas: `${D} .k-dock-body:not([hidden]) .k-aitalk-seeing`,
    app: `${D} .k-dock-body:not([hidden]) .k-aitalk-seeing`,
  },
];
test("K767-UI-021 下絵との突き合わせ：v107-dock-create（作る会話が入った右のパネルの枠・頭・会話・札の置き場所・幅 375・768・1440）。作った後の詳細は ?ai=1 で、右のパネルが「高本のAI」のタブで開いて始まる", async ({
  browser,
  page,
}) => {
  const bad: string[] = [];
  for (const w of MATCH_WIDTHS) {
    const { rows, bad: miss } = await matchMock(
      browser,
      "v107-dock-create",
      w,
      async (pg) => {
        await mockCreateTalk(pg);
        await openTalk(pg, w);
        await pg.setViewportSize({ width: w, height: w === 375 ? 812 : 900 });
      },
      { pairs: DOCK_PAIRS, base: "/dev/mock/v107-gray", blur: true },
    );
    expect(rows.length, `幅 ${w}：比べた値が 0 件`).toBeGreaterThan(0);
    bad.push(...miss);
  }
  expect(bad, bad.join("\n")).toEqual([]);
  const t = await mockCreateTalk(page);
  await openTalk(page, 1440);
  await chatBox(page).fill(CT_SAY);
  await chatSend(page).click();
  await expect.poll(() => t.says.length).toBe(1);
  await fillRequired(page, "セイコー様へ 12 月分の作業報告書を送る");
  await page.getByRole("button", { name: "作る", exact: true }).click();
  await expectArrived(page, /\?ai=1/);
  await expect(dock(page)).toBeVisible();
  await expect(dockAiTab(page)).toHaveAttribute("aria-current", "true");
});
