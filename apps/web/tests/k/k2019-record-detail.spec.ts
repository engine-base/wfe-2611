// K-2019「台帳の 1 件 /records/:id を本物の口につなぐ（中身を読む・次の段階へ）」の試験（実 Chrome・実装より先に積む）。
//   的：本物の道 /records/<id>。見た目は下絵と同じ部品（apps/web/features/V2/record-detail/views.tsx の RecordDetailView）に口の答えを渡したもの。
//   正の絵：下絵 /dev/mock/v2/v2-record-detail の状態 default・move・guest。
//   口は k2019-records-mock.ts（台帳の形を読む口は K-2018 の持ち物・仮の名前）。行 ID（K2019-UI-…）は 11_tickets/K-2019.md の行の表と 1 対 1。
//   この葉に無い物：段階が動いた後に自分のAI が配る物のカード・次の一手の文・子チケットとつながりの区画・直接編集・追加項目の小窓（台帳の形の画面へのリンクにする）。
//   待つのは要素と口の数（固定の待ちは使わない）。段階が動いたかは、口に届いた体と口の答えの後の形で見る。
//   テストはチケットを作る人が書き、実装する人は変えない（D-128.125）
import { expect, test, type Page } from "@playwright/test";
import { expectDisabled } from "../_lib/hydrated";
import {
  DEALS,
  MSG,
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
const about = (page: Page) => page.getByRole("region", { name: "この件について" });
const moveBtn = (page: Page) => page.getByRole("button", { name: "次の段階へ（受注）" });
/** 今日（日本時間）の YYYY-MM-DD */
const todayJst = (): string => new Date(Date.now() + 9 * 3600_000).toISOString().slice(0, 10);

test("K2019-UI-020 開く：1 件・同じ台帳の一覧・台帳の形を 1 回ずつ読み、題（h1）は 1 件の名前。頭に番号・「営業 › 案件」・「7 日動いていません」。この件についてに 段階（提案）と台帳の形の項目が並び順どおり（顧客・金額・確度・担当・提案日）。本文と、この件の動き 3 行。左の一覧は 6 件で開いている行に印", async ({
  page,
}) => {
  const m = await mockRecords(page);
  const r = minato(m);
  await openDetail(page, r.id);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(TITLE);
  const detail = page.getByRole("article", { name: TITLE });
  await expect(detail.getByText(r.number, { exact: true })).toBeVisible();
  await expect(detail.getByText("営業 › 案件", { exact: true })).toBeVisible();
  await expect(detail.getByText("7 日動いていません")).toBeVisible();
  const terms = about(page).locator("dt");
  await expect(terms).toHaveText(["段階", "顧客", "金額", "確度", "担当", "提案日"]);
  const values = about(page).locator("dd");
  await expect(values).toHaveText(["提案", "みなと食品 山田様", "3,300,000 円", "70%", "高本 聖斗", "2026-09-03"]);
  await expect(page.getByRole("region", { name: "本文" })).toContainText("商品画像の切り抜きと色合わせ");
  const moves = page.getByRole("group", { name: "この件の動き" });
  await expect(moves.locator("tbody tr")).toHaveCount(3);
  await expect(moves).toContainText("足しました");
  await expect(moves).toContainText("「リード」から「提案」へ動かしました");
  await expect(moves).toContainText("中身を直しました");
  await expect(moves).toContainText("佐藤 花子");
  const list = page.getByRole("table", { name: "案件の一覧" });
  await expect(list.locator("tbody tr")).toHaveCount(6);
  await expect(list.getByRole("link", { name: "東和商事 業務システム" })).toHaveAttribute(
    "href",
    new RegExp(`/records/${m.rows[DEALS.id]![5]!.id}$`),
  );
  await expect(list.locator('tbody tr[aria-current="true"], tbody tr[data-open]')).toHaveCount(1);
  expect(m.reads).toEqual({ ledgers: 1, list: 1, get: 1 });
  expect(m.listed).toEqual([DEALS.id]);
  expect(m.strays).toEqual([]);
});

test("K2019-UI-021 次の段階へ：「次の段階へ（受注）」で小窓（提案 → 受注・受注日は今日・金額は今の値）。「受注にする」で口に { version, stage_id: 受注, occurred_on: 今日, amount: 3300000 } が 1 回飛び、答えの後に小窓が閉じ、段階が「受注」・止まっている札が消え、知らせ「段階を「受注」にしました」。受注は終わりの段なので「次の段階へ」は消える。配る物のカードは出ない", async ({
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
  await expect(d.getByRole("checkbox")).toHaveCount(0);
  await expect(d.getByText(/配るもの/)).toHaveCount(0);
  const open = m.hold();
  const go = d.getByRole("button", { name: "受注にする", exact: true });
  await go.click();
  await expect.poll(() => m.moves.length).toBe(1);
  await expectDisabled(go);
  // 答えが来るまでは段階を変えて見せない
  await expect(about(page).locator("dd").first()).toHaveText("提案");
  open();
  await expect(d).toHaveCount(0);
  expect(m.moves[0]).toEqual({
    id: r.id,
    body: { version: 1, stage_id: stageId(DEALS, "won"), occurred_on: todayJst(), amount: 3_300_000 },
  });
  await expect(about(page).locator("dd").first()).toHaveText("受注");
  await expect(page.getByText("7 日動いていません")).toHaveCount(0);
  await expect(toastOf(page, "段階を「受注」にしました")).toBeVisible();
  await expect(page.getByRole("button", { name: /次の段階へ/ })).toHaveCount(0);
  expect(m.moves).toHaveLength(1);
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
  // 404：閉じて見つからない時の文
  await moveBtn(page).click();
  m.force.move.push(refuse(404, "NOT_FOUND"));
  await go.click();
  await expect(d).toHaveCount(0);
  await expect(page.getByText(MSG["E-PAGE-001"])).toBeVisible();
  expect(m.moves).toHaveLength(3);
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

test("K2019-UI-024 直せる人・形を変えられる人：担当のメンバー（1 件は can_edit true・台帳は can_edit false）には「次の段階へ」は出るが「追加項目を足す」「並べ替える」は出ない。台帳の形を変えられる人には 2 つとも台帳の形の画面（/settings/ledgers）へのリンクで出る（小窓は開かない）。1 件が can_edit false なら押す物は 1 つも出ない", async ({
  page,
}) => {
  const m = await mockRecords(page, { ledgers: [{ ...DEALS, can_edit: false }], wide: false, canAdd: false });
  const r = minato(m);
  await openDetail(page, r.id);
  await expect(moveBtn(page)).toBeVisible();
  await expect(about(page).getByRole("link", { name: "追加項目を足す" })).toHaveCount(0);
  await expect(about(page).getByRole("link", { name: "並べ替える" })).toHaveCount(0);
  m.ledgers = [DEALS];
  await page.reload();
  for (const name of ["追加項目を足す", "並べ替える"])
    await expect(about(page).getByRole("link", { name })).toHaveAttribute("href", "/settings/ledgers");
  m.force.get.push({ status: 200, body: { data: detailOf({ ...r, can_edit: false, mine: false }, { can_delete: false }) } });
  await page.reload();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(TITLE);
  await expect(page.getByRole("button", { name: /次の段階へ/ })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "直接編集" })).toHaveCount(0);
});

test("K2019-UI-025 この葉に無い物：「直接編集」は押せない形（title「直接編集（準備中）」）。子チケット・つながりの区画、次の一手の文、「AI は止まっています」の帯は出ない。「自分のAIに頼む」は /ai/talk へのリンク。消す押す物は画面に無い", async ({
  page,
}) => {
  const m = await mockRecords(page);
  await openDetail(page, minato(m).id);
  const edit = page.getByRole("button", { name: "直接編集" });
  await expect(edit).toHaveAttribute("aria-disabled", "true");
  await expect(edit).toHaveAttribute("title", "直接編集（準備中）");
  await expect(page.getByRole("link", { name: "自分のAIに頼む" })).toHaveAttribute("href", "/ai/talk");
  await expect(page.getByRole("region", { name: "子チケット" })).toHaveCount(0);
  await expect(page.getByRole("region", { name: "つながり" })).toHaveCount(0);
  await expect(page.locator(".k-v2d-ask")).toHaveCount(0);
  await expect(page.getByText("AI は止まっています")).toHaveCount(0);
  await expect(page.getByRole("button", { name: /消す/ })).toHaveCount(0);
  expect(m.strays).toEqual([]);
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
    await expect(page.getByRole("heading", { level: 1 })).toHaveCount(1);
    await page.keyboard.press("Escape");
  }
  await openDetail(page, r.id, 375);
  await expect(page.getByRole("table", { name: "案件の一覧" })).toBeHidden();
  await expect(page.getByRole("link", { name: "一覧へ" })).toHaveAttribute("href", `/records?ledger=${DEALS.id}`);
});
