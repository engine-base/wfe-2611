// K-2019「台帳の 1 件 /records/:id を本物の口につなぐ（中身を読む・次の段階へ）」の試験（実 Chrome・実装より先に積む）。
//   的：本物の道 /records/<id>。見た目は下絵と同じ部品（apps/web/features/V2/record-detail/views.tsx の RecordDetailView）に口の答えを渡したもの。
//   正の絵：下絵 /dev/mock/v2/v2-record-detail の状態 default・move・guest。
//   口は k2019-records-mock.ts（台帳の形を読む口は K-2018 の listLedgerDefs）。行 ID（K2019-UI-…）は 11_tickets/K-2019.md の行の表と 1 対 1。
//   追加項目の小窓・閲覧のみの形・AI が止まっている帯は k2019-records-ai.spec.ts。「直接編集」の小窓の中は k2064-records-add.spec.ts（K-2064）。
//   待つのは要素と口の数（固定の待ちは使わない）。段階が動いたかは、口に届いた体と口の答えの後の形で見る。
//   テストはチケットを作る人が書き、実装する人は変えない（D-128.125）
import { expect, test, type Page } from "@playwright/test";
import { expectDisabled } from "../_lib/hydrated";
import {
  AI,
  ASK,
  DEALS,
  FOUND_TICKET,
  MINATO_TICKETS,
  MSG,
  WON_DISPATCH,
  WIDTHS,
  detailOf,
  dialogOf,
  mockRecords,
  openDetail,
  overflowX,
  refuse,
  stageId,
  toastOf,
  type RecordsMock,
} from "./k2019-records-mock";

const TITLE = "みなと食品 画像編集サービス";
const MOVE = "次の段階へ";
const minato = (m: RecordsMock) => m.rows[DEALS.id]!.find((r) => r.title === TITLE)!;
/** 小窓を開いている間は後ろが読み上げの木から外れるので、区画は役でなく要素で当てる */
const about = (page: Page) => page.locator('section[aria-label="この件について"]');
const linksOf = (page: Page) => page.locator('section[aria-label="子チケット・つながり"]');
const moveBtn = (page: Page) => page.getByRole("button", { name: "次の段階へ（受注）" });
/** 今日（日本時間）の YYYY-MM-DD */
const todayJst = (): string => new Date(Date.now() + 9 * 3600_000).toISOString().slice(0, 10);

test("K2019-UI-020 開く：1 件・同じ台帳の一覧・台帳の形を 1 回ずつ読み、題（h1）は 1 件の名前。頭に番号・「営業 › 案件」・「7 日動いていません」・次の一手（案の ask）。この件についてに 段階（提案）と台帳の項目が並び順どおり（顧客・金額・確度・担当・提案日）。本文、子チケット 2 行とつながり 1 行、この件の動き 3 つ＋終わっていない子チケットの 2 つ、「いま：高本 聖斗」。左の一覧は 6 件で開いている行に印", async ({
  page,
}) => {
  const m = await mockRecords(page);
  const r = minato(m);
  await openDetail(page, r.id);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(TITLE);
  const detail = page.getByRole("article", { name: TITLE });
  await expect(detail.getByText(r.number, { exact: true })).toBeVisible();
  await expect(detail.getByText("営業 › 案件", { exact: true })).toBeVisible();
  await expect(detail.getByText("7 日動いていません", { exact: true })).toBeVisible();
  await expect(detail.getByText(ASK)).toBeVisible();
  const terms = about(page).locator("dt");
  await expect(terms).toHaveText(["段階", "顧客", "金額", "確度", "担当", "提案日"]);
  const values = about(page).locator("dd");
  await expect(values).toHaveText(["提案", "みなと食品 山田様", "3,300,000 円", "70%", "高本 聖斗", "2026-09-03"]);
  await expect(page.getByRole("region", { name: "本文" })).toContainText("商品画像の切り抜きと色合わせ");
  // 子チケット 2 行・つながり 1 行（番号・題・段階のタグ・行き先）
  const links = linksOf(page);
  await expect(links.getByRole("heading", { name: "子チケット 2" })).toBeVisible();
  await expect(links.getByRole("heading", { name: "つながり 1" })).toBeVisible();
  await expect(links.locator(".k-f4-links-row")).toHaveCount(3);
  await expect(links).toContainText("EG-101");
  await expect(links).toContainText("追いメールを送る");
  await expect(links).toContainText("承認待ち");
  await expect(links).toContainText("みなと食品 キックオフ準備");
  await expect(links.getByRole("link", { name: /追いメールを送る/ })).toHaveAttribute("href", /\/tickets\//);
  // この件の動き：記録 3 つ ＋ 終わっていない子チケット 2 つ（承認待ちは now・ほかは wait）
  const moves = page.getByRole("group", { name: "この件の動き" });
  await expect(moves.locator(".k-v2d-step")).toHaveCount(5);
  await expect(moves).toContainText("足しました");
  await expect(moves).toContainText("「リード」から「提案」へ動かしました");
  await expect(moves).toContainText("中身を直しました");
  await expect(moves.locator('.k-v2d-step[data-mark="now"]')).toHaveText("追いメールを送る");
  await expect(moves.locator('.k-v2d-step[data-mark="wait"]')).toHaveText("見積の内訳を直す");
  await expect(page.getByText("いま：高本 聖斗")).toBeVisible();
  const list = page.getByRole("table", { name: "案件の一覧" });
  await expect(list.locator("tbody tr")).toHaveCount(6);
  await expect(list.getByRole("link", { name: "東和商事 業務システム" })).toHaveAttribute(
    "href",
    new RegExp(`/records/${m.rows[DEALS.id]![5]!.id}$`),
  );
  await expect(list.locator('tbody tr[aria-current="true"], tbody tr[data-open]')).toHaveCount(1);
  expect(m.reads).toMatchObject({ ledgers: 1, list: 1, get: 1 });
  await expect.poll(() => m.listed).toEqual([DEALS.id]);
  expect(m.strays).toEqual([]);
});

test("K2019-UI-021 次の段階へ：「次の段階へ（受注）」で小窓（提案 → 受注・受注日は今日・金額は今の値・「受注にすると、高本のAIが配るもの」に 2 行）。1 つを外して「受注にする」で口に { version, stage_id, occurred_on, amount, dispatch_ids: 外さなかった 1 つ } が 1 回飛び、答えを待つ間は押せず段階は変えて見せない。答えの後に段階が「受注」・止まっている札と次の一手が消え、知らせ「段階を「受注」にしました」「高本のAIが次の仕事を配ります」・子チケットに 1 行増える。受注は終わりの段階なので「次の段階へ」は消える", async ({
  page,
}) => {
  const m = await mockRecords(page);
  const r = minato(m);
  await openDetail(page, r.id);
  await moveBtn(page).click();
  const d = dialogOf(page, MOVE);
  await expect(d).toContainText("提案 → 受注");
  await expect(d.getByLabel("受注日")).toHaveValue(todayJst());
  await expect(d.getByLabel("金額（円）")).toHaveValue("3300000");
  const box = d.getByRole("group", { name: `受注にすると、${AI}が配るもの` });
  await expect(box.getByRole("checkbox")).toHaveCount(2);
  await expect(box).toContainText("経理のAI社員 → 着手金の請求書");
  await expect(box).toContainText("確認の後、承認待ちへ");
  await expect(box).toContainText("高本 聖斗 → キックオフの日程の候補メール");
  await box.getByRole("checkbox", { name: /キックオフの日程の候補メール/ }).uncheck();
  const open = m.hold();
  const go = d.getByRole("button", { name: "受注にする", exact: true });
  await go.click();
  await expect.poll(() => m.moves.length).toBe(1);
  await expectDisabled(go);
  // 答えが来るまでは段階を変えて見せない
  await expect(about(page).locator("dd").first()).toHaveText("提案");
  open();
  await expect(d).toHaveCount(0);
  await expect
    .poll(() => m.moves[0])
    .toEqual({
      id: r.id,
      body: {
        version: 1,
        stage_id: stageId(DEALS, "won"),
        occurred_on: todayJst(),
        amount: 3_300_000,
        dispatch_ids: [WON_DISPATCH[0]!.id],
      },
    });
  await expect(about(page).locator("dd").first()).toHaveText("受注");
  await expect(page.getByText("7 日動いていません")).toHaveCount(0);
  await expect(page.getByText(ASK)).toHaveCount(0);
  await expect(toastOf(page, "段階を「受注」にしました")).toBeVisible();
  await expect(toastOf(page, `${AI}が次の仕事を配ります`)).toBeVisible();
  await expect(linksOf(page).getByRole("heading", { name: "子チケット 3" })).toBeVisible();
  await expect(linksOf(page)).toContainText("着手金の請求書");
  await expect(page.getByRole("button", { name: /次の段階へ/ })).toHaveCount(0);
  await expect.poll(() => m.moves).toHaveLength(1);
});

test("K2019-UI-022 動かす断り：409 E-REC-020（先にほかの人が変えた）は小窓を閉じて文を知らせ、1 件を 1 回読み直す。404 は小窓を閉じて見つからない時の文。503 は小窓を開いたまま赤い箱に文（段階は変わらない）。金額に数でない字を入れたら欄の下に文が出て口を呼ばない。やめる・Esc は口を呼ばない", async ({
  page,
}) => {
  const m = await mockRecords(page);
  const r = minato(m);
  await openDetail(page, r.id);
  const d = dialogOf(page, MOVE);
  const go = d.getByRole("button", { name: "受注にする", exact: true });
  // やめる・Esc
  await moveBtn(page).click();
  await d.getByRole("button", { name: "やめる", exact: true }).click();
  await expect(d).toHaveCount(0);
  await moveBtn(page).click();
  await expect(d).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(d).toHaveCount(0);
  expect(m.moves).toHaveLength(0);
  // 入力の誤り
  await moveBtn(page).click();
  await d.getByLabel("金額（円）").fill("三百万");
  await go.click();
  await expect(d.getByText("金額は 0 以上の整数で入れてください")).toBeVisible();
  expect(m.moves).toHaveLength(0);
  await d.getByLabel("金額（円）").fill("3300000");
  // 503：開いたまま
  m.force.move.push(refuse(503, "E-PAGE-003"));
  await go.click();
  await expect(d.getByRole("alert")).toContainText(MSG["E-PAGE-003"]);
  await expect(about(page).locator("dd").first()).toHaveText("提案");
  // 409：閉じて読み直す
  m.force.move.push(refuse(409, "E-REC-020"));
  await go.click();
  await expect(d).toHaveCount(0);
  await expect(toastOf(page, MSG["E-REC-020"])).toBeVisible();
  await expect.poll(() => m.reads.get).toBe(2);
  // 失敗の知らせは自分で閉じるまで残る（notice.tsx）。下の中央で「次の段階へ」に重なるので、人と同じく「閉じる」で消してから押す
  const told = page.locator(".k-toast").filter({ hasText: MSG["E-REC-020"] });
  await told.getByRole("button", { name: "閉じる", exact: true }).click();
  await expect(told).toHaveCount(0);
  // 404：閉じて見つからない時の文
  await moveBtn(page).click();
  m.force.move.push(refuse(404, "NOT_FOUND"));
  await go.click();
  await expect(d).toHaveCount(0);
  await expect(page.getByText(MSG["E-PAGE-001"])).toBeVisible();
  await expect.poll(() => m.moves).toHaveLength(3);
});

test("K2019-UI-023 見えない・読めない：1 件の口が 404 なら見つからない時の文と「台帳へ戻る」（/records）だけが出て、題・項目は出ない。503 なら調子が悪い時の文と「もう一度読む」で 1 回読み直して中身が出る", async ({
  page,
}) => {
  const m = await mockRecords(page);
  const r = minato(m);
  m.force.get.push(refuse(404, "NOT_FOUND"));
  await openDetail(page, r.id);
  await expect(page.getByText(MSG["E-PAGE-001"])).toBeVisible();
  await expect(page.getByRole("link", { name: "台帳へ戻る" })).toHaveAttribute("href", "/records");
  await expect(page.getByText(TITLE)).toHaveCount(0);
  await expect(page.getByRole("region", { name: "この件について" })).toHaveCount(0);
  m.force.get.push(refuse(503, "E-PAGE-003"));
  await page.reload();
  await expect(page.getByText(MSG["E-PAGE-003"])).toBeVisible();
  await page.getByRole("button", { name: "もう一度読む" }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(TITLE);
});

test("K2019-UI-024 直せる人・形を変えられる人・管理者：担当のメンバー（1 件は can_edit true・台帳は can_edit false）には「次の段階へ」は出るが「追加項目を足す」「並べ替える」「記録 3 件を見る」は出ない。1 件が can_edit false なら押す物（次の段階へ・直接編集・子を足す・つながりを足す・外す）は 1 つも出ない。管理者で台帳の形を変えられる人には「記録 3 件を見る」（/audit）と「追加項目を足す」「並べ替える」が出る", async ({
  page,
}) => {
  const m = await mockRecords(page, {
    ledgers: [{ ...DEALS, can_edit: false }],
    wide: false,
    canAdd: false,
    roleId: "member",
  });
  const r = minato(m);
  await openDetail(page, r.id);
  await expect(moveBtn(page)).toBeVisible();
  await expect(about(page).getByRole("button", { name: "追加項目を足す" })).toHaveCount(0);
  await expect(about(page).getByRole("button", { name: "並べ替える" })).toHaveCount(0);
  await expect(page.getByRole("link", { name: /記録 \d+ 件を見る/ })).toHaveCount(0);
  m.force.get.push({
    status: 200,
    body: {
      data: detailOf(
        { ...r, can_edit: false, mine: false },
        { can_delete: false, shares: null, tickets: MINATO_TICKETS },
      ),
    },
  });
  await page.reload();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(TITLE);
  await expect(linksOf(page)).toContainText("追いメールを送る");
  for (const name of [/次の段階へ/, "直接編集", "子を足す", "つながりを足す", "外す"])
    await expect(page.getByRole("button", { name })).toHaveCount(0);
  // 管理者・台帳の形を変えられる人
  m.roleId = "owner";
  m.ledgers = [DEALS];
  m.wide = true;
  await page.reload();
  await expect(page.getByRole("link", { name: "記録 3 件を見る" })).toHaveAttribute("href", "/audit");
  for (const name of ["追加項目を足す", "並べ替える"])
    await expect(about(page).getByRole("button", { name })).toBeVisible();
});

test("K2019-UI-025 「直接編集」は押せる形で「（準備中）」の字が無い。「高本のAIに頼む」は /ai/talk へのリンク。消す押す物は画面に無い", async ({
  page,
}) => {
  const m = await mockRecords(page);
  await openDetail(page, minato(m).id);
  const edit = page.getByRole("button", { name: "直接編集" });
  await expect(edit).toBeEnabled();
  await expect(edit).not.toHaveAttribute("title", /準備中/);
  await expect(page.getByRole("link", { name: `${AI}に頼む` })).toHaveAttribute("href", "/ai/talk");
  await expect(page.getByRole("button", { name: /消す/ })).toHaveCount(0);
  expect(m.strays).toEqual([]);
  expect(m.moves).toEqual([]);
});

test('K2019-UI-027 チケットを付ける：「つながりを足す」で小窓（つながりの種類は「関連」が選ばれている）→ 探す欄に字 → 候補を選んで「足す」で口に { ticket_id, kind: "related" } が 1 回飛び、小窓が閉じ「チケットを付けました」・つながりが 2 行になる。「子を足す」では「子チケット」が選ばれていて { kind: "child" } が飛ぶ。409 E-REC-041 は小窓の中に正本の文で開いたまま', async ({
  page,
}) => {
  const m = await mockRecords(page);
  const r = minato(m);
  await openDetail(page, r.id);
  const d = dialogOf(page, "つながりを足す");
  await linksOf(page).getByRole("button", { name: "つながりを足す", exact: true }).click();
  await expect(d.getByRole("radio", { name: /関連/ })).toBeChecked();
  await expect(d.getByRole("radio")).toHaveCount(2);
  const add = d.getByRole("button", { name: "足す", exact: true });
  await expectDisabled(add);
  await d.getByLabel("チケットを探す").fill("見積");
  await d
    .getByRole("list", { name: "候補" })
    .getByRole("button", { name: /EG-107/ })
    .click();
  await expect.poll(() => m.searches).toEqual(["見積"]);
  // 断り：開いたまま
  m.force.link.push(refuse(409, "E-REC-041"));
  await add.click();
  await expect(d.getByText(MSG["E-REC-041"])).toBeVisible();
  const open = m.hold();
  await add.click();
  await expect.poll(() => m.links.length).toBe(2);
  await expectDisabled(add);
  open();
  await expect(d).toHaveCount(0);
  await expect.poll(() => m.links[1]).toEqual({ id: r.id, body: { ticket_id: FOUND_TICKET.id, kind: "related" } });
  await expect(toastOf(page, "チケットを付けました")).toBeVisible();
  await expect(linksOf(page).getByRole("heading", { name: "つながり 2" })).toBeVisible();
  // 子を足す
  await linksOf(page).getByRole("button", { name: "子を足す", exact: true }).click();
  await expect(d.getByRole("radio", { name: /子チケット/ })).toBeChecked();
  await d.getByLabel("チケットを探す").fill("再提出");
  await d
    .getByRole("list", { name: "候補" })
    .getByRole("button", { name: /EG-107/ })
    .click();
  await add.click();
  await expect.poll(() => m.links.length).toBe(3);
  await expect.poll(() => m.links[2]?.body).toEqual({ ticket_id: FOUND_TICKET.id, kind: "child" });
  // やめる・Esc は口を呼ばない
  await linksOf(page).getByRole("button", { name: "子を足す", exact: true }).click();
  await expect(d).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(d).toHaveCount(0);
  await expect.poll(() => m.links).toHaveLength(3);
});

test("K2019-UI-028 つながりを外す：つながりの行の「外す」で確かめ「つながりを外しますか」→「外す」で口が 1 回飛び、行が消え「つながりを外しました」。やめるは口を呼ばない。503 は確かめの中に正本の文で開いたまま行は残る。子チケットの行に「外す」は無い", async ({
  page,
}) => {
  const m = await mockRecords(page);
  const r = minato(m);
  await openDetail(page, r.id);
  const off = linksOf(page).getByRole("button", { name: "EG-103 とのつながりを外す" });
  await expect(linksOf(page).getByRole("button", { name: /とのつながりを外す/ })).toHaveCount(1);
  const c = page.getByRole("alertdialog", { name: "つながりを外しますか" });
  await off.click();
  await c.getByRole("button", { name: "やめる", exact: true }).click();
  await expect(c).toHaveCount(0);
  expect(m.unlinks).toEqual([]);
  await off.click();
  m.force.unlink.push(refuse(503, "E-PAGE-003"));
  await c.getByRole("button", { name: "外す", exact: true }).click();
  await expect(c.getByText(MSG["E-PAGE-003"])).toBeVisible();
  await expect(linksOf(page).getByRole("heading", { name: "つながり 1", includeHidden: true })).toBeVisible();
  await c.getByRole("button", { name: "外す", exact: true }).click();
  await expect(c).toHaveCount(0);
  await expect
    .poll(() => m.unlinks)
    .toEqual([
      { id: r.id, ticket: MINATO_TICKETS[2]!.ticket_id },
      { id: r.id, ticket: MINATO_TICKETS[2]!.ticket_id },
    ]);
  await expect(toastOf(page, "つながりを外しました")).toBeVisible();
  await expect(linksOf(page).getByRole("heading", { name: "つながり 0" })).toBeVisible();
});

test("K2019-UI-026 幅：375／768／1440 で横のはみ出しが 0（中身・「次の段階へ」の小窓）。375 では右の中身だけが出て「一覧へ」が /records?ledger=<その台帳の id> を指す。h1 は 1 つ", async ({
  page,
}) => {
  const m = await mockRecords(page);
  const r = minato(m);
  for (const w of WIDTHS) {
    await openDetail(page, r.id, w);
    await expect(about(page)).toBeVisible();
    expect(await overflowX(page), `中身 ${w}`).toBeLessThanOrEqual(0);
    await moveBtn(page).click();
    await expect(dialogOf(page, MOVE)).toBeVisible();
    expect(await overflowX(page), `小窓 ${w}`).toBeLessThanOrEqual(0);
    await expect(page.locator("h1")).toHaveCount(1);
    await page.keyboard.press("Escape");
  }
  await openDetail(page, r.id, 375);
  await expect(page.getByRole("table", { name: "案件の一覧" })).toBeHidden();
  await expect(page.getByRole("link", { name: "一覧へ" })).toHaveAttribute("href", `/records?ledger=${DEALS.id}`);
});
