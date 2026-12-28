// K-2019「台帳 /records を本物の口につなぐ（一覧・台帳を切り替える・リストを取り込む）」の試験（実 Chrome・実装より先に積む）。
//   的：本物の道 /records（?ledger=<台帳の id>）。見た目は下絵と同じ部品（apps/web/features/V2/records/views.tsx の RecordsView）に口の答えを渡したもの。
//   正の絵：下絵 /dev/mock/v2/v2-records の状態 default・list・stuck・other・switch・member・guest・import・import-target・import-draft・empty。
//   口は k2019-records-mock.ts（台帳の形を読む口は K-2018 の listLedgerDefs）。行 ID（K2019-UI-…）は 11_tickets/K-2019.md の行の表と 1 対 1。
//   自分のAI の案・AI が止まっている帯・閲覧のみの形は k2019-records-ai.spec.ts。下絵が準備中の形で描いた「<台帳の名前>を足す」は押せない形であることを見る。
//   待つのは要素と口の数（固定の待ちは使わない）。画面に見えた物から裏の終わりを推さない（口に届いた体と、口の答えの後の形を見る）。
//   テストはチケットを作る人が書き、実装する人は変えない（D-128.125）
import { expect, test } from "@playwright/test";
import { expectArrived } from "../_lib/arrive";
import { expectDisabled } from "../_lib/hydrated";
import {
  AI,
  CUSTOMERS_CSV,
  CUSTOMER_TITLES,
  DEALS,
  DRAFT_ID,
  DRAFT_NOTE,
  draftOf,
  INQUIRIES,
  INVOICES,
  MSG,
  UI_TEXT,
  WIDTHS,
  bodyRows,
  dialogOf,
  laneOf,
  mockRecords,
  openRecords,
  overflowX,
  pickFile,
  refuse,
  sixDeals,
  tableOf,
  toList,
  toastOf,
} from "./k2019-records-mock";

const IMPORT = "リストを取り込む";
const READ = `${AI}に読ませる`;
const importBtn = (page: import("@playwright/test").Page) => page.getByRole("button", { name: IMPORT, exact: true });
/** 小窓を 3 段目（下書き）まで進める */
async function toDraft(page: import("@playwright/test").Page, csv = CUSTOMERS_CSV): Promise<void> {
  await importBtn(page).click();
  const d = dialogOf(page, IMPORT);
  await pickFile(page, "顧客リスト_2026.csv", csv);
  await d.getByRole("button", { name: "次へ", exact: true }).click();
  await d.getByRole("button", { name: READ, exact: true }).click();
  await expect(d.getByRole("list", { name: "台帳の下書き" })).toBeVisible({ timeout: 15_000 });
}

test("K2019-UI-001 開く：台帳の形を 1 回・最初の台帳（営業の案件）の一覧を 1 回読み、カンバンに段階の 5 列（リード 1・商談 0・提案 2・受注 3・失注 0）とカード 6 枚。カードの上の小さい字は顧客・題の下は金額。要約「営業 › 案件：6 件・見込みの合計 9,476,000 円」。止まっている 2 件に日数の札", async ({
  page,
}) => {
  const m = await mockRecords(page);
  await openRecords(page);
  for (const [label, n] of [
    ["リード", 1],
    ["商談", 0],
    ["提案", 2],
    ["受注", 3],
    ["失注", 0],
  ] as const)
    await expect(laneOf(page, "案件", label, n)).toBeVisible();
  await expect(page.locator(".k-v2kb-card")).toHaveCount(6);
  await expect(page.getByText("営業 › 案件：6 件・見込みの合計 9,476,000 円")).toBeVisible();
  const offer = laneOf(page, "案件", "提案", 2);
  await expect(offer.getByText("7日 止まっている")).toBeVisible();
  await expect(offer.getByText("12日 止まっている")).toBeVisible();
  await expect(offer.getByText("3,300,000 円")).toBeVisible();
  await expect(offer.getByText("みなと食品 山田様")).toBeVisible();
  // カードの題は 1 件の道へ
  const first = sixDeals()[0]!;
  await expect(page.getByRole("link", { name: first.title, exact: true })).toHaveAttribute(
    "href",
    new RegExp(`/records/${m.rows[DEALS.id]![0]!.id}$`),
  );
  expect(m.reads).toMatchObject({ ledgers: 1, list: 1, get: 0 });
  await expect.poll(() => m.listed).toEqual([DEALS.id]);
  expect(m.adviceAsks).toEqual([]);
  expect(m.strays).toEqual([]);
});

test("K2019-UI-002 リストと絞り込み：「リスト」で表に 6 行・列は台帳の形の list_columns のとおり 案件／段階／金額／担当／止まって（題の下に顧客）。金額は桁区切り・無い値は「—」。「止まっている」の札で 2 行、「自分の担当」で 4 行、そのまま探す欄に「みなと」で 1 行（札の件数は「1 件（全部で 6 件）」）。口は増えない", async ({
  page,
}) => {
  const m = await mockRecords(page);
  await openRecords(page);
  await toList(page);
  await expect(bodyRows(page, "案件")).toHaveCount(6);
  await expect(tableOf(page, "案件").locator("thead th")).toHaveText(["案件", "段階", "金額", "担当", "止まって"]);
  await expect(bodyRows(page, "案件").filter({ hasText: "みなと食品 画像編集サービス" })).toContainText(
    "みなと食品 山田様",
  );
  const minato = bodyRows(page, "案件").filter({ hasText: "みなと食品 画像編集サービス" });
  await expect(minato).toContainText("3,300,000");
  await expect(minato).toContainText("提案");
  await expect(minato).toContainText("高本 聖斗");
  await expect(minato).toContainText("7日");
  await expect(bodyRows(page, "案件").filter({ hasText: "ひかり亭 テーブル注文" })).toContainText("—");
  const show = page.getByRole("group", { name: "絞り込みで絞る" });
  await show.getByRole("button", { name: "止まっている 2", exact: true }).click();
  await expect(bodyRows(page, "案件")).toHaveCount(2);
  await expect(page.getByText("段階が 7 日以上動いていないものです。")).toBeVisible();
  await show.getByRole("button", { name: "自分の担当 4", exact: true }).click();
  await expect(bodyRows(page, "案件")).toHaveCount(4);
  await page.getByLabel("題・顧客・担当で探す").fill("みなと");
  await expect(bodyRows(page, "案件")).toHaveCount(1);
  await expect(page.getByRole("group", { name: "検索条件" }).getByRole("status")).toHaveText("1 件（全部で 6 件）");
  await expect.poll(() => m.reads.list).toBe(1);
});

test("K2019-UI-003 台帳を切り替える：箱はグループごと（営業・経理・会社の全部）に件数つきで並び、いまの台帳に印。「請求」を選ぶと一覧の口に請求の id が 1 回飛び、道が ?ledger=<請求の id> になり、リストだけ（見え方の切り替え・絞り込みの札なし）で列が 請求／段階／案件／金額／期日（「止まって」は無い）。読み直しても請求のまま。知らない id は見つからない時の文", async ({
  page,
}) => {
  const m = await mockRecords(page);
  await openRecords(page);
  await page.getByRole("button", { name: "台帳を切り替える（いま：営業の案件）" }).click();
  for (const g of ["営業の台帳", "経理の台帳", "会社の全部の台帳"])
    await expect(page.getByRole("group", { name: g })).toBeVisible();
  await expect(page.getByRole("group", { name: "営業の台帳" }).getByLabel("いま見ている台帳")).toBeVisible();
  await expect(page.getByRole("menuitem", { name: /案件/ })).toContainText("6");
  await expect(page.getByRole("menuitem", { name: /請求/ })).toContainText("1");
  await page.getByRole("menuitem", { name: /請求/ }).click();
  await expectArrived(page, new RegExp(`[?&]ledger=${INVOICES.id}`));
  await expect(tableOf(page, "請求").locator("thead th")).toHaveText(["請求", "段階", "案件", "金額", "期日"]);
  await expect(bodyRows(page, "請求")).toHaveCount(1);
  await expect(bodyRows(page, "請求").first()).toContainText("2026-10-31");
  await expect(page.getByRole("tab", { name: "カンバン" })).toHaveCount(0);
  await expect(page.getByRole("group", { name: "絞り込みで絞る" })).toHaveCount(0);
  await expect(page.getByText("経理 › 請求：1 件・入金待ち 1,826,000 円")).toBeVisible();
  await expect(page.getByText(UI_TEXT.listOnly)).toBeVisible();
  await expect.poll(() => m.listed).toEqual([DEALS.id, INVOICES.id]);
  await page.reload();
  await expect(bodyRows(page, "請求")).toHaveCount(1);
  await expect.poll(() => m.listed.at(-1)).toBe(INVOICES.id);
  // 道の ?ledger= が知らない台帳なら、見つからない時の文（最初の台帳に黙って替えない）
  await page.goto(`/records?ledger=${INQUIRIES.id.replace(/3$/, "9")}`);
  await expect(page.getByText(MSG["E-PAGE-001"])).toBeVisible();
});

test("K2019-UI-012 段階が消えた 1 件（stage_id が null）：カンバンの最後に「未設定 1 件」の列が出て（件が無ければ列は出ない）、リストの段階は「未設定」。止まっている札は付かない", async ({
  page,
}) => {
  const rows = sixDeals().map((r, i) => (i === 3 ? { ...r, stage_id: null, stuck_days: null } : r));
  await mockRecords(page, { rows: { [DEALS.id]: rows } });
  await openRecords(page);
  await expect(laneOf(page, "案件", "未設定", 1)).toBeVisible();
  await expect(laneOf(page, "案件", "未設定", 1).getByRole("link", { name: "ひかり亭 テーブル注文" })).toBeVisible();
  await expect(laneOf(page, "案件", "リード", 0)).toBeVisible();
  await expect(page.getByRole("group", { name: "案件のカンバン" }).getByRole("region")).toHaveCount(6);
  await toList(page);
  await expect(bodyRows(page, "案件").filter({ hasText: "ひかり亭 テーブル注文" })).toContainText("未設定");
});

test("K2019-UI-004 役ごとの形：メンバー（一覧の meta が wide false・can_add false）には「あなたの担当 2 件」・リストだけ・切り替えの箱でなく札・「台帳の形を変える」「リストを取り込む」「案件を足す」が無い。0 件で足せない人には、押す物の無い「まだ案件がありません」", async ({
  page,
}) => {
  const mine = sixDeals()
    .filter((r) => r.owner?.name === "佐藤 花子")
    .map((r) => ({ ...r, mine: true }));
  const m = await mockRecords(page, {
    ledgers: [{ ...DEALS, can_edit: false }],
    rows: { [DEALS.id]: mine },
    wide: false,
    canAdd: false,
  });
  await openRecords(page);
  await expect(page.getByText("営業 › 案件：あなたの担当 2 件")).toBeVisible();
  await expect(bodyRows(page, "案件")).toHaveCount(2);
  await expect(page.getByRole("tab", { name: "カンバン" })).toHaveCount(0);
  await expect(page.getByRole("button", { name: /台帳を切り替える/ })).toHaveCount(0);
  await expect(page.getByRole("link", { name: "台帳の形を変える" })).toHaveCount(0);
  await expect(importBtn(page)).toHaveCount(0);
  await expect(page.getByRole("button", { name: "案件を足す" })).toHaveCount(0);
  // 0 件・足せない人（閲覧のみの人は、共有の仕組みができるまで 0 件）
  m.rows[DEALS.id] = [];
  await page.reload();
  await expect(page.getByRole("region", { name: "まだ案件がありません" })).toBeVisible();
  await expect(importBtn(page)).toHaveCount(0);
  await expect(page.getByRole("button", { name: "案件を足す" })).toHaveCount(0);
});

test("K2019-UI-005 0 件（足せる人）：「まだ案件がありません」と「リストを取り込む」が出る。「案件を足す」は押せない形（title「案件を足す（準備中）」・押しても口を呼ばない）。台帳が 1 つも無ければ「まだ台帳がありません」と台帳の形への入口", async ({
  page,
}) => {
  const m = await mockRecords(page, { rows: { [DEALS.id]: [], [INVOICES.id]: [], [INQUIRIES.id]: [] } });
  await openRecords(page);
  const empty = page.getByRole("region", { name: "まだ案件がありません" });
  await expect(empty).toBeVisible();
  await expect(empty.getByRole("button", { name: IMPORT, exact: true })).toBeVisible();
  const add = empty.getByRole("button", { name: "案件を足す" });
  await expect(add).toHaveAttribute("aria-disabled", "true");
  await expect(add).toHaveAttribute("title", "案件を足す（準備中）");
  await add.dispatchEvent("click");
  await expect(page.getByRole("dialog")).toHaveCount(0);
  expect(m.strays).toEqual([]);
  m.ledgers = [];
  await page.goto("/records");
  await expect(page.getByRole("region", { name: "まだ台帳がありません" })).toBeVisible();
  await expect(page.getByRole("link", { name: "台帳の形を決める" })).toHaveAttribute("href", "/settings/ledgers");
  await expect.poll(() => m.reads.list).toBe(1);
});

test("K2019-UI-006 読めない時：一覧の口が 503 なら Kaname の調子が悪い時の文と「もう一度読む」が出て、押すと 1 回読み直して表が出る。台帳の形の口が 503 でも同じ文（一覧の口は呼ばない）", async ({
  page,
}) => {
  const m = await mockRecords(page);
  m.force.list.push(refuse(503, "E-PAGE-003"));
  await page.goto("/records");
  await expect(page.getByText(MSG["E-PAGE-003"])).toBeVisible();
  await expect(page.locator(".k-v2kb-card")).toHaveCount(0);
  await page.getByRole("button", { name: "もう一度読む" }).click();
  await expect(page.locator(".k-v2kb-card")).toHaveCount(6);
  await expect.poll(() => m.reads.list).toBe(2);
  m.force.ledgers.push(refuse(503, "E-PAGE-003"));
  await page.goto("/records");
  await expect(page.getByText(MSG["E-PAGE-003"])).toBeVisible();
  await expect.poll(() => m.reads.list).toBe(2);
});

test("K2019-UI-007 リストを取り込む：CSV（8 行）を選ぶ → 入れる台帳は今の台帳 → 「高本のAIに読ませる」で下書きを頼む口に { ledger_id, file_name, columns, rows } が 1 回・読む口を ready まで読み（待つ間は押せない形）→ 3 段目に読んで分かったこと・案・AI のひとこと・まとめる行・下書き 6 行 → 「台帳に入れる」で口に { ledger_id, rows: 6 件の名前, draft_id } が 1 回飛び、小窓が閉じ「台帳「案件」に 6 件入れました」が出て、一覧を読み直して 12 件になる", async ({
  page,
}) => {
  const m = await mockRecords(page);
  await openRecords(page);
  await importBtn(page).click();
  const d = dialogOf(page, IMPORT);
  await expect(d).toBeVisible();
  const next = d.getByRole("button", { name: "次へ", exact: true });
  await expectDisabled(next);
  await pickFile(page, "顧客リスト_2026.csv", CUSTOMERS_CSV);
  await expect(d.getByText("顧客リスト_2026.csv（8 行）")).toBeVisible();
  await next.click();
  await expect(d.getByLabel("入れる台帳")).toContainText("営業 › 案件");
  // 読んでいる間：頼む口の答えを止め、読む口は 1 回目 pending・2 回目 ready
  m.draftStates = ["pending"];
  const open = m.hold();
  const read = d.getByRole("button", { name: READ, exact: true });
  await read.click();
  await expect.poll(() => m.draftAsks.length).toBe(1);
  await expect(d.getByText(UI_TEXT.aiReading)).toBeVisible();
  await expectDisabled(read);
  open();
  const lines = CUSTOMERS_CSV.split("\r\n").map((x) => x.split(","));
  await expect
    .poll(() => m.draftAsks[0])
    .toEqual({ ledger_id: DEALS.id, file_name: "顧客リスト_2026.csv", columns: lines[0], rows: lines.slice(1) });
  await expect(d.getByRole("list", { name: "台帳の下書き" })).toBeVisible({ timeout: 15_000 });
  await expect.poll(() => m.reads.draft).toBe(2);
  await expect(d.getByText("会社名・担当・電話・最後に連絡した日")).toBeVisible();
  await expect(d.getByText("台帳「案件」に 6 件の下書き（同じ会社の 2 組はまとめる）")).toBeVisible();
  await expect(d.getByText(DRAFT_NOTE)).toBeVisible();
  await expect(d.getByRole("list", { name: "まとめる行" }).getByRole("listitem")).toHaveCount(2);
  await expect(d.getByRole("list", { name: "まとめる行" })).toContainText(
    "3 行目「北浜ロジスティクス」と 6 行目「（株）北浜ロジスティクス」",
  );
  await expect(d.getByRole("list", { name: "台帳の下書き" }).getByRole("listitem")).toHaveCount(6);
  expect(m.imports).toEqual([]);
  await d.getByRole("button", { name: "台帳に入れる", exact: true }).click();
  await expect.poll(() => m.imports.length).toBe(1);
  await expect
    .poll(() => m.imports[0])
    .toEqual({ ledger_id: DEALS.id, rows: CUSTOMER_TITLES.map((title) => ({ title })), draft_id: DRAFT_ID });
  await expect(d).toHaveCount(0);
  await expect(toastOf(page, "台帳「案件」に 6 件入れました")).toBeVisible();
  await expect(toastOf(page, "段階は「リード」です。担当と金額は、1 件ずつ開いて入れます")).toBeVisible();
  await expect.poll(() => m.reads.list).toBe(2);
  await expect(laneOf(page, "案件", "リード", 7)).toBeVisible();
  await expect(page.getByText("営業 › 案件：12 件・見込みの合計 9,476,000 円")).toBeVisible();
});

test("K2019-UI-008 取り込みの断りと揺れ：Excel・CSV でないファイル・行の無い CSV・上限＋1 行・2 MB 超えは小窓の中の文で断り「次へ」は押せないまま（口 0 回）。読ませる口が 409 E-REC-030・E-REC-031・403・503 なら 2 段目のまま正本の文。下書きが failed なら「高本のAIが読めませんでした。…」。送っている間「台帳に入れる」は押せず口は 1 回。取り込む口の 403・503 は小窓を開いたまま文を出し行は増えない。やめる・Esc は口を呼ばずに閉じる", async ({
  page,
}) => {
  const m = await mockRecords(page);
  await openRecords(page);
  await importBtn(page).click();
  const d = dialogOf(page, IMPORT);
  const next = d.getByRole("button", { name: "次へ", exact: true });
  const cases: [string, string | Buffer, string, string][] = [
    ["顧客.xlsx", "PK", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", UI_TEXT.excel],
    ["提案書.pdf", "%PDF", "application/pdf", UI_TEXT.notCsv],
    ["空.csv", "会社名,担当\r\n", "text/csv", UI_TEXT.empty],
    [
      "多い.csv",
      ["会社名", ...Array.from({ length: 501 }, (_, i) => `会社 ${i + 1}`)].join("\n"),
      "text/csv",
      UI_TEXT.tooMany,
    ],
    ["大きい.csv", Buffer.alloc(2 * 1024 * 1024 + 1, "a"), "text/csv", UI_TEXT.tooBig],
  ];
  for (const [name, body, mime, text] of cases) {
    await pickFile(page, name, body, mime);
    await expect(d.getByText(text), name).toBeVisible();
    await expectDisabled(next);
  }
  expect(m.draftAsks).toEqual([]);
  // 読ませる口の断り：2 段目のまま正本の文
  await pickFile(page, "顧客リスト_2026.csv", CUSTOMERS_CSV);
  await next.click();
  const read = d.getByRole("button", { name: READ, exact: true });
  const refusals: [number, keyof typeof MSG][] = [
    [409, "E-REC-030"],
    [409, "E-REC-031"],
    [403, "FORBIDDEN"],
    [503, "E-PAGE-003"],
  ];
  for (const [status, code] of refusals) {
    m.force.draftAsk.push(refuse(status, code));
    await read.click();
    await expect(d.getByRole("alert"), code).toContainText(MSG[code]);
    await expect(d.getByLabel("入れる台帳")).toBeVisible();
  }
  expect(m.reads.draft).toBe(0);
  // 下書きが failed
  m.draftStates = ["failed"];
  await read.click();
  await expect(d.getByText(UI_TEXT.aiFailed)).toBeVisible({ timeout: 15_000 });
  await expect(d.getByLabel("入れる台帳")).toBeVisible();
  await d.getByRole("button", { name: "やめる", exact: true }).click();
  await expect(d).toHaveCount(0);
  // 二度押し：答えを止めている間は押せない・口は 1 回
  await toDraft(page);
  const open = m.hold();
  const go = d.getByRole("button", { name: "台帳に入れる", exact: true });
  m.force.import.push(refuse(503, "E-PAGE-003"));
  await go.click();
  await expect.poll(() => m.imports.length).toBe(1);
  await expectDisabled(go);
  open();
  await expect(d.getByRole("alert")).toContainText(MSG["E-PAGE-003"]);
  await expect(d).toBeVisible();
  m.force.import.push(refuse(403, "FORBIDDEN"));
  await go.click();
  await expect.poll(() => m.imports.length).toBe(2);
  await expect(d.getByRole("alert")).toContainText(MSG.FORBIDDEN);
  await page.keyboard.press("Escape");
  await expect(d).toHaveCount(0);
  await expect.poll(() => m.imports).toHaveLength(2);
  await expect.poll(() => m.reads.list).toBe(1);
  await expect(page.locator(".k-v2kb-card")).toHaveCount(6);
});

test("K2019-UI-009 別の台帳に入れる：入れる台帳を「経理 › 請求」に替えて入れると、口に請求の id が飛び、入れた後は請求の台帳に替わる（道も ?ledger=<請求の id>）。段階の無い台帳は選べない形で、開くとリストだけ（カンバンの切り替えは出ない）", async ({
  page,
}) => {
  const noStage = { ...INQUIRIES, stages: [] };
  const m = await mockRecords(page, { ledgers: [DEALS, INVOICES, noStage] });
  await openRecords(page);
  await importBtn(page).click();
  const d = dialogOf(page, IMPORT);
  await pickFile(page, "顧客.csv", "会社名\nあおば製作所\nひかり印刷");
  await d.getByRole("button", { name: "次へ", exact: true }).click();
  await d.getByLabel("入れる台帳").click();
  await expectDisabled(page.getByRole("option", { name: "会社の全部 › 問い合わせ" }));
  await page.getByRole("option", { name: "経理 › 請求" }).click();
  // 自分のAI の下書き（まとめる行の無い 2 件）を返す
  const two = {
    ...draftOf(INVOICES.id, "ready", "顧客.csv"),
    line_count: 2,
    merged: [],
    rows: [
      { title: "あおば製作所", note: "", lines: [1] },
      { title: "ひかり印刷", note: "", lines: [2] },
    ],
  };
  m.force.draftGet.push({ status: 200, body: { data: two } });
  await d.getByRole("button", { name: READ, exact: true }).click();
  await expect(d.getByText("台帳「請求」に 2 件の下書き")).toBeVisible({ timeout: 15_000 });
  await expect(d.getByText(/同じ会社の/)).toHaveCount(0);
  await expect(d.getByRole("list", { name: "まとめる行" })).toHaveCount(0);
  await expect.poll(() => m.draftAsks[0]).toMatchObject({ ledger_id: INVOICES.id });
  await d.getByRole("button", { name: "台帳に入れる", exact: true }).click();
  await expect.poll(() => m.imports.length).toBe(1);
  await expect
    .poll(() => m.imports[0])
    .toEqual({
      ledger_id: INVOICES.id,
      rows: [{ title: "あおば製作所" }, { title: "ひかり印刷" }],
      draft_id: DRAFT_ID,
    });
  await expectArrived(page, new RegExp(`[?&]ledger=${INVOICES.id}`));
  await expect(toastOf(page, "台帳「請求」に 2 件入れました")).toBeVisible();
  await expect(bodyRows(page, "請求")).toHaveCount(3);
  await expect(bodyRows(page, "請求").first()).toContainText("請求前");
  await page.goto(`/records?ledger=${noStage.id}`);
  await expect(page.getByText("まだ問い合わせがありません")).toBeVisible();
  await expect(page.getByRole("tab", { name: "カンバン" })).toHaveCount(0);
});

test("K2019-UI-010 下絵が準備中の形で描いた「案件を足す」：件が在る時も 0 件の時も aria-disabled（title「案件を足す（準備中）」）で、押しても口を呼ばず小窓も開かない", async ({
  page,
}) => {
  const m = await mockRecords(page);
  await openRecords(page);
  const add = page.getByRole("button", { name: "案件を足す" });
  await expect(add).toHaveAttribute("aria-disabled", "true");
  await expect(add).toHaveAttribute("title", "案件を足す（準備中）");
  await add.dispatchEvent("click");
  await expect(page.getByRole("dialog")).toHaveCount(0);
  m.rows[DEALS.id] = [];
  await page.reload();
  const empty = page.getByRole("region", { name: "まだ案件がありません" }).getByRole("button", { name: "案件を足す" });
  await expect(empty).toHaveAttribute("aria-disabled", "true");
  await empty.dispatchEvent("click");
  await expect(page.getByRole("dialog")).toHaveCount(0);
  expect(m.strays).toEqual([]);
});

test("K2019-UI-011 幅：375／768／1440 で、カンバン・リスト・取り込みの小窓（下書きの段）のどれも横のはみ出しが 0。h1 は 1 つ", async ({
  page,
}) => {
  await mockRecords(page);
  for (const w of WIDTHS) {
    await openRecords(page, "", w);
    await expect(page.locator(".k-v2kb-card").first()).toBeVisible();
    expect(await overflowX(page), `カンバン ${w}`).toBeLessThanOrEqual(0);
    await toList(page);
    await expect(bodyRows(page, "案件")).toHaveCount(6);
    expect(await overflowX(page), `リスト ${w}`).toBeLessThanOrEqual(0);
    await toDraft(page);
    expect(await overflowX(page), `小窓 ${w}`).toBeLessThanOrEqual(0);
    // 小窓を開いている間、後ろの h1 は読み上げの木から外れるので、要素の数で見る
    await expect(page.locator("h1")).toHaveCount(1);
  }
});
