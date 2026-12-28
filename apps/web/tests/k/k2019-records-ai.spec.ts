// K-2019「台帳と台帳の 1 件：自分のAI の案・AI が止まっている帯・閲覧のみの形・追加項目の小窓・配るものの無い小窓」の試験（実 Chrome・実装より先に積む）。
//   的：本物の道 /records と /records/<id>。正の絵：下絵 /dev/mock/v2/v2-records の状態 stuck・guest・stopped と、
//   /dev/mock/v2/v2-record-detail の状態 fields・guest・stopped・move。
//   口は k2019-records-mock.ts。行 ID（K2019-UI-…）は 11_tickets/K-2019.md の行の表と 1 対 1。
//   待つのは要素と口の数（固定の待ちは使わない）。案を待つ読み直し（5 秒おき）と下書きの読み直し（2 秒おき）は、要素が出るまでの上限を長めに取る。
//   テストはチケットを作る人が書き、実装する人は変えない（D-128.125）
import { expect, test, type Page } from "@playwright/test";
import { expectDisabled } from "../_lib/hydrated";
import {
  ADVICE_ID,
  ADVICE_TEXT,
  AI,
  ASK,
  CUSTOMERS_CSV,
  DEALS,
  MSG,
  UI_TEXT,
  WIDTHS,
  bodyRows,
  dialogOf,
  fieldId,
  mockRecords,
  openDetail,
  openRecords,
  overflowX,
  pickFile,
  record,
  refuse,
  stageId,
  tableOf,
  toastOf,
  type LedgerApi,
  type RecordsMock,
} from "./k2019-records-mock";

const TITLE = "みなと食品 画像編集サービス";
const FIELDS = "追加項目を足す・並べ替える";
/** K-2018 の正本の文（E-LDG-002・11_tickets/K-2018.md） */
const LDG_STALE = "別の人が先にこの台帳の形を変えました。読み直してから、もう一度お試しください";
const minato = (m: RecordsMock) => m.rows[DEALS.id]!.find((r) => r.title === TITLE)!;
/** 小窓を開いている間は後ろが読み上げの木から外れるので、役でなく要素で当てる */
const about = (page: Page) => page.locator('section[aria-label="この件について"]');
const chips = (page: Page) => page.getByRole("group", { name: "絞り込みで絞る" });
/** 札の字は件数つき（下絵 v2-records：「止まっている 2」）。どの試験も 6 件のうち 2 件が止まっている */
const stuckOnly = (page: Page) => chips(page).getByRole("button", { name: "止まっている 2", exact: true }).click();
const deal = (page: Page) => page.getByRole("button", { name: "配る", exact: true });
const self = (page: Page) => page.getByRole("button", { name: "私がやる", exact: true });

test('K2019-UI-030 案のカード：「止まっている」を選ぶと、一覧の meta.advice の案（題「高本のAI」・案の文・「配る」「私がやる」）が出る。案を頼む口は呼ばない。「配る」で片付ける口に { action: "deal" } が 1 回・待つ間は 2 つとも押せない形・カードが消え「高本のAIの案のとおりに配りました」', async ({
  page,
}) => {
  const m = await mockRecords(page, { advice: ADVICE_TEXT });
  await openRecords(page);
  await expect(page.getByText(ADVICE_TEXT)).toHaveCount(0);
  await stuckOnly(page);
  await expect(page.getByText(ADVICE_TEXT)).toBeVisible();
  await expect(page.getByText(AI, { exact: true }).first()).toBeVisible();
  await expect(self(page)).toBeVisible();
  const open = m.hold();
  await deal(page).click();
  await expect.poll(() => m.resolves.length).toBe(1);
  await expectDisabled(deal(page));
  await expectDisabled(self(page));
  open();
  await expect(page.getByText(ADVICE_TEXT)).toHaveCount(0);
  await expect.poll(() => m.resolves).toEqual([{ id: ADVICE_ID, body: { action: "deal" } }]);
  await expect(toastOf(page, `${AI}の案のとおりに配りました`)).toBeVisible();
  expect(m.adviceAsks).toEqual([]);
  expect(m.strays).toEqual([]);
});

test('K2019-UI-031 案の片付けの揺れ：「私がやる」は { action: "self" } が 1 回でカードが消え「あなたのタスクに入れました」。409 E-REC-034 は正本の文を知らせて一覧を 1 回読み直しカードは消える。503 は正本の文を知らせてカードは残る', async ({
  page,
}) => {
  const m = await mockRecords(page, { advice: ADVICE_TEXT });
  await openRecords(page);
  await stuckOnly(page);
  // 503：カードは残る
  m.force.resolve.push(refuse(503, "E-PAGE-003"));
  await self(page).click();
  await expect(toastOf(page, MSG["E-PAGE-003"])).toBeVisible();
  await expect(page.getByText(ADVICE_TEXT)).toBeVisible();
  await expect.poll(() => m.reads.list).toBe(1);
  // 私がやる
  await self(page).click();
  await expect.poll(() => m.resolves.length).toBe(2);
  await expect.poll(() => m.resolves[1]).toEqual({ id: ADVICE_ID, body: { action: "self" } });
  await expect(page.getByText(ADVICE_TEXT)).toHaveCount(0);
  await expect(toastOf(page, "あなたのタスクに入れました")).toBeVisible();
  // 409 E-REC-034：ほかの人が先に片付けた（読み直した一覧には案がもう無い）
  m.advice = ADVICE_TEXT;
  m.adviceState = "ready";
  await page.reload();
  await stuckOnly(page);
  await expect(page.getByText(ADVICE_TEXT)).toBeVisible();
  const before = m.reads.list;
  m.advice = null;
  m.adviceState = "none";
  m.force.resolve.push(refuse(409, "E-REC-034"));
  await deal(page).click();
  await expect(toastOf(page, MSG["E-REC-034"])).toBeVisible();
  await expect.poll(() => m.reads.list).toBe(before + 1);
  await expect(page.getByText(ADVICE_TEXT)).toHaveCount(0);
});

test("K2019-UI-032 案を頼む：案が無く（advice null・advice_state none）止まっている件が在る時に「止まっている」を選ぶと、案を頼む口に { ledger_id } が 1 回だけ飛び（札を選び直しても 2 回目は呼ばない）、一覧を読み直して案のカードが出る。頼む口が 409 E-REC-030 ならカードも知らせも出ない。メンバーには札が無く頼む口を呼ばない", async ({
  page,
}) => {
  const m = await mockRecords(page);
  m.adviceAfter = 1;
  await openRecords(page);
  await stuckOnly(page);
  await expect.poll(() => m.adviceAsks.length).toBe(1);
  await expect.poll(() => m.adviceAsks[0]).toEqual({ ledger_id: DEALS.id });
  await chips(page).getByRole("button", { name: "すべて 6", exact: true }).click();
  await stuckOnly(page);
  await expect(page.getByText(ADVICE_TEXT)).toBeVisible({ timeout: 20_000 });
  await expect.poll(() => m.adviceAsks).toHaveLength(1);
  // PC がつながっていない：何も出さない
  const m2page = await page.context().newPage();
  const m2 = await mockRecords(m2page);
  m2.force.adviceAsk.push(refuse(409, "E-REC-030"));
  await openRecords(m2page);
  await stuckOnly(m2page);
  await expect.poll(() => m2.adviceAsks.length).toBe(1);
  await expect(bodyRows(m2page, "案件").or(m2page.locator(".k-v2kb-card")).first()).toBeVisible();
  await expect(m2page.getByText(MSG["E-REC-030"])).toHaveCount(0);
  await expect(deal(m2page)).toHaveCount(0);
  await expect.poll(() => m2.reads.list).toBe(1);
  await m2page.close();
  // メンバー：札が無い・頼まない
  const m3page = await page.context().newPage();
  const m3 = await mockRecords(m3page, {
    ledgers: [{ ...DEALS, can_edit: false }],
    wide: false,
    canAdd: false,
    roleId: "member",
  });
  await openRecords(m3page);
  await expect(bodyRows(m3page, "案件")).toHaveCount(6);
  await expect(chips(m3page)).toHaveCount(0);
  expect(m3.adviceAsks).toEqual([]);
  await m3page.close();
});

test("K2019-UI-033 AI が止まっている（台帳の形の口の meta.ai.stopped が true）：/records に帯「AI は止まっています」が出て、「止まっている」を選んでも案のカードは出ず頼む口も呼ばない。取り込みの 2 段目の「高本のAIに読ませる」は押せない形で「AI は止まっています。直ると読ませられます」。1 件には帯が出て次の一手は出ない。一覧と「次の段階へ」は動く", async ({
  page,
}) => {
  const m = await mockRecords(page, { advice: ADVICE_TEXT, ai: { name: AI, stopped: true } });
  await openRecords(page);
  await expect(page.getByText("AI は止まっています", { exact: true })).toBeVisible();
  await expect(page.locator(".k-v2kb-card")).toHaveCount(6);
  await stuckOnly(page);
  await expect(page.locator(".k-v2kb-card")).toHaveCount(2);
  await expect(page.getByText(ADVICE_TEXT)).toHaveCount(0);
  await expect(deal(page)).toHaveCount(0);
  // 取り込みの 2 段目
  await page.getByRole("button", { name: "リストを取り込む", exact: true }).click();
  const d = dialogOf(page, "リストを取り込む");
  await pickFile(page, "顧客リスト_2026.csv", CUSTOMERS_CSV);
  await d.getByRole("button", { name: "次へ", exact: true }).click();
  await expectDisabled(d.getByRole("button", { name: `${AI}に読ませる`, exact: true }));
  await expect(d.getByText(UI_TEXT.aiStopped)).toBeVisible();
  await page.keyboard.press("Escape");
  expect(m.adviceAsks).toEqual([]);
  expect(m.draftAsks).toEqual([]);
  // 1 件
  const r = minato(m);
  await openDetail(page, r.id);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(TITLE);
  await expect(page.getByText("AI は止まっています", { exact: true })).toBeVisible();
  await expect(page.getByText(ASK)).toHaveCount(0);
  await page.getByRole("button", { name: "次の段階へ（受注）" }).click();
  await dialogOf(page, "次の段階へ").getByRole("button", { name: "受注にする", exact: true }).click();
  await expect.poll(() => m.moves.length).toBe(1);
  await expect(about(page).locator("dd").first()).toHaveText("受注");
});

test("K2019-UI-034 閲覧のみ（取引先の人・meta.shared true）：/records は札「閲覧のみ」・要約「営業 › 案件：共有された 2 件」・リストだけ・列は 案件／段階／次の予定／更新（金額と担当は出ない）・下に説明の文・足す・取り込む・台帳の形を変える・選ぶ箱は無い。1 件は札「閲覧のみ」・この件については 段階・いつから・次の予定 だけと説明の文で、押す物・本文・子チケット・動きは無い", async ({
  page,
}) => {
  const plan = {
    id: fieldId("proposed").replace(/5$/, "6"),
    key: "next_plan",
    name: "次の予定",
    type: "date" as const,
    required: false,
    options: null,
    role: null,
    position: 6,
  };
  const ledger: LedgerApi = { ...DEALS, can_edit: false, fields: [...DEALS.fields, plan] };
  const shared = (title: string, stage: string, day: string) =>
    record(ledger, title, stage, {
      can_edit: false,
      data: { [plan.id]: day },
      updated_at: "2026-09-12T03:00:00.000Z",
      stage_entered_at: "2026-09-03T03:00:00.000Z",
    });
  const rows = [shared(TITLE, "offer", "2026-09-20"), shared("みなと食品 追加の撮影", "talk", "2026-10-01")];
  const m = await mockRecords(page, {
    ledgers: [ledger],
    rows: { [ledger.id]: rows },
    wide: false,
    canAdd: false,
    shared: true,
    roleId: "requester",
  });
  await openRecords(page);
  await expect(page.getByText("閲覧のみ", { exact: true })).toBeVisible();
  await expect(page.getByText("営業 › 案件：共有された 2 件")).toBeVisible();
  await expect(tableOf(page, "案件").locator("thead th")).toHaveText(["案件", "段階", "次の予定", "更新"]);
  await expect(bodyRows(page, "案件")).toHaveCount(2);
  await expect(bodyRows(page, "案件").first()).toContainText("2026-09-20");
  await expect(bodyRows(page, "案件").first()).toContainText("9/12");
  await expect(page.getByText(UI_TEXT.shared)).toBeVisible();
  await expect(page.getByRole("tab", { name: "カンバン" })).toHaveCount(0);
  await expect(chips(page)).toHaveCount(0);
  for (const name of ["リストを取り込む", "案件を足す", /台帳を切り替える/])
    await expect(page.getByRole("button", { name })).toHaveCount(0);
  await expect(page.getByRole("link", { name: "台帳の形を変える" })).toHaveCount(0);
  await openDetail(page, rows[0]!.id);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(TITLE);
  await expect(page.getByRole("article", { name: TITLE }).getByText("閲覧のみ", { exact: true })).toBeVisible();
  await expect(about(page).locator("dt")).toHaveText(["段階", "いつから", "次の予定"]);
  await expect(about(page).locator("dd")).toHaveText(["提案", "9/3", "2026-09-20"]);
  await expect(about(page).getByText(UI_TEXT.readOnly)).toBeVisible();
  await expect(page.getByRole("region", { name: "本文" })).toHaveCount(0);
  await expect(page.getByRole("region", { name: "子チケット・つながり" })).toHaveCount(0);
  await expect(page.getByRole("group", { name: "この件の動き" })).toHaveCount(0);
  for (const name of [/次の段階へ/, "直接編集", "追加項目を足す"])
    await expect(page.getByRole("button", { name })).toHaveCount(0);
  expect(m.adviceAsks).toEqual([]);
  expect(m.strays).toEqual([]);
});

test("K2019-UI-035 追加項目を足す・並べ替える：「追加項目を足す」で小窓（行は台帳の項目・必須は札・ほかは ×・種類の選び肢は台帳の形の口の種類）。名前「次の連絡日」・種類「日付」で「足す」、「確度」を × して「決める」と、台帳の形を変える口に { version, stages: 今の段階のまま, fields: 小窓の並び } が 1 回飛び、小窓が閉じ「項目の並びを決めました」。台帳の形と 1 件を 1 回ずつ読み直し「この件について」に「次の連絡日 —」が増える", async ({
  page,
}) => {
  const m = await mockRecords(page);
  const r = minato(m);
  await openDetail(page, r.id);
  await about(page).getByRole("button", { name: "追加項目を足す" }).click();
  const d = dialogOf(page, FIELDS);
  const list = d.getByRole("list", { name: "項目の並び" });
  await expect(list.getByRole("listitem")).toHaveCount(5);
  await expect(list.getByText("必須", { exact: true })).toHaveCount(3);
  await expect(list.getByRole("button", { name: /を消す$/ })).toHaveCount(2);
  await expect(list).toContainText("金額（円）");
  await d.getByLabel("種類").click();
  await expect(page.getByRole("option")).toHaveText([
    "文字",
    "金額（円）",
    "割合（%）",
    "選択",
    "メンバー",
    "日付",
    "リンク",
  ]);
  await page.getByRole("option", { name: "日付", exact: true }).click();
  await d.getByLabel("項目の名前").fill("次の連絡日");
  await d.getByRole("button", { name: "足す", exact: true }).click();
  await expect(list.getByRole("listitem")).toHaveCount(6);
  await list.getByRole("button", { name: "追加項目「確度」を消す" }).click();
  await expect(list.getByRole("listitem")).toHaveCount(5);
  expect(m.defSaves).toEqual([]);
  await d.getByRole("button", { name: "決める", exact: true }).click();
  await expect.poll(() => m.defSaves.length).toBe(1);
  await expect(d).toHaveCount(0);
  await expect.poll(() => m.defSaves[0]?.id).toBe(DEALS.id);
  await expect.poll(() => Object.keys(m.defSaves[0]?.body ?? {}).sort()).toEqual(["fields", "stages", "version"]);
  await expect.poll(() => m.defSaves[0]?.body["version"]).toBe(1);
  await expect
    .poll(() => (m.defSaves[0]?.body["stages"] as { id: string; name: string }[]).map((x) => [x.id, x.name]))
    .toEqual(DEALS.stages.map((x) => [x.id, x.name]));
  await expect
    .poll(() =>
      (m.defSaves[0]?.body["fields"] as { id?: string; name: string; type: string }[]).map((x) => [
        x.id ?? null,
        x.name,
        x.type,
      ]),
    )
    .toEqual([
      [fieldId("customer"), "顧客", "text"],
      [fieldId("amount"), "金額", "money"],
      [fieldId("owner"), "担当", "member"],
      [fieldId("proposed"), "提案日", "date"],
      [null, "次の連絡日", "date"],
    ]);
  await expect(toastOf(page, "項目の並びを決めました")).toBeVisible();
  await expect(about(page).locator("dt")).toHaveText(["段階", "顧客", "金額", "担当", "提案日", "次の連絡日"]);
  await expect(about(page).locator("dd").last()).toHaveText("—");
  expect(m.reads).toMatchObject({ ledgers: 2, get: 2 });
  expect(m.strays).toEqual([]);
});

test("K2019-UI-036 追加項目の小窓の揺れ：やめる・Esc は口を呼ばず、変えた物は残らない。名前が空で「足す」は並びに入らない。口が 503 なら小窓は開いたまま正本の文。409 なら小窓を閉じて文を知らせ、台帳の形と 1 件を読み直す", async ({
  page,
}) => {
  const m = await mockRecords(page);
  await openDetail(page, minato(m).id);
  const d = dialogOf(page, FIELDS);
  const list = d.getByRole("list", { name: "項目の並び" });
  const openIt = () => about(page).getByRole("button", { name: "並べ替える" }).click();
  await openIt();
  await list.getByRole("button", { name: "追加項目「確度」を消す" }).click();
  await expect(list.getByRole("listitem")).toHaveCount(4);
  await d.getByRole("button", { name: "やめる", exact: true }).click();
  await expect(d).toHaveCount(0);
  await openIt();
  await expect(list.getByRole("listitem")).toHaveCount(5);
  await d.getByLabel("項目の名前").fill("  ");
  await d.getByRole("button", { name: "足す", exact: true }).click();
  await expect(list.getByRole("listitem")).toHaveCount(5);
  await page.keyboard.press("Escape");
  await expect(d).toHaveCount(0);
  expect(m.defSaves).toEqual([]);
  // 503：開いたまま
  await openIt();
  m.force.defSave.push(refuse(503, "E-PAGE-003"));
  await d.getByRole("button", { name: "決める", exact: true }).click();
  await expect(d.getByRole("alert")).toContainText(MSG["E-PAGE-003"]);
  // 409：閉じて知らせて読み直す
  const before = { ...m.reads };
  m.force.defSave.push({ status: 409, body: { error: "conflict", code: "E-LDG-002", message: LDG_STALE } });
  await d.getByRole("button", { name: "決める", exact: true }).click();
  await expect(d).toHaveCount(0);
  await expect(toastOf(page, LDG_STALE)).toBeVisible();
  await expect.poll(() => m.reads.ledgers).toBe(before.ledgers + 1);
  await expect.poll(() => m.reads.get).toBe(before.get + 1);
  await expect.poll(() => m.defSaves).toHaveLength(2);
});

test("K2019-UI-037 配るものの無い段階・金額の役の印の無い台帳：配るものの無い段階へ動かす小窓には「…が配るもの」の箱が出ず、送る体の dispatch_ids は空で知らせの補足は出ない。金額の役の印（role amount）の無い台帳の 1 件の小窓には金額の欄が出ず、送る体に amount は無い", async ({
  page,
}) => {
  const m = await mockRecords(page);
  m.dispatch = {};
  const r = minato(m);
  await openDetail(page, r.id);
  await page.getByRole("button", { name: "次の段階へ（受注）" }).click();
  const d = dialogOf(page, "次の段階へ");
  await expect(d.getByLabel("受注日")).toBeVisible();
  await expect(d.getByText(/が配るもの/)).toHaveCount(0);
  await expect(d.getByRole("checkbox")).toHaveCount(0);
  await d.getByRole("button", { name: "受注にする", exact: true }).click();
  await expect.poll(() => m.moves.length).toBe(1);
  await expect
    .poll(() => m.moves[0]?.body)
    .toMatchObject({ stage_id: stageId(DEALS, "won"), dispatch_ids: [], amount: 3_300_000 });
  await expect(toastOf(page, "段階を「受注」にしました")).toBeVisible();
  await expect(page.getByText(`${AI}が次の仕事を配ります`)).toHaveCount(0);
  // 金額の役の印の無い台帳
  const plain: LedgerApi = {
    ...DEALS,
    fields: DEALS.fields.map((x) => (x.role === "amount" ? { ...x, role: null } : x)),
  };
  const p2 = await page.context().newPage();
  const m2 = await mockRecords(p2, { ledgers: [plain] });
  const hikari = m2.rows[DEALS.id]!.find((x) => x.title === "ひかり亭 テーブル注文")!;
  await openDetail(p2, hikari.id);
  await p2.getByRole("button", { name: "次の段階へ（商談）" }).click();
  const d2 = dialogOf(p2, "次の段階へ");
  await expect(d2.getByLabel("商談日")).toBeVisible();
  await expect(d2.getByLabel("金額（円）")).toHaveCount(0);
  await d2.getByRole("button", { name: "商談にする", exact: true }).click();
  await expect.poll(() => m2.moves.length).toBe(1);
  await expect
    .poll(() => Object.keys(m2.moves[0]?.body ?? {}).sort())
    .toEqual(["dispatch_ids", "occurred_on", "stage_id", "version"]);
  await p2.close();
});

test("K2019-UI-038 幅：375／768／1440 で、案のカード・追加項目の小窓・配るものつきの小窓のどれも横のはみ出しが 0。h1 は 1 つ", async ({
  page,
}) => {
  const m = await mockRecords(page, { advice: ADVICE_TEXT });
  const r = minato(m);
  for (const w of WIDTHS) {
    await openRecords(page, "", w);
    await stuckOnly(page);
    await expect(page.getByText(ADVICE_TEXT)).toBeVisible();
    expect(await overflowX(page), `案のカード ${w}`).toBeLessThanOrEqual(0);
    await openDetail(page, r.id, w);
    await about(page).getByRole("button", { name: "追加項目を足す" }).click();
    await expect(dialogOf(page, FIELDS)).toBeVisible();
    expect(await overflowX(page), `追加項目の小窓 ${w}`).toBeLessThanOrEqual(0);
    await page.keyboard.press("Escape");
    await page.getByRole("button", { name: "次の段階へ（受注）" }).click();
    await expect(dialogOf(page, "次の段階へ").getByRole("checkbox")).toHaveCount(2);
    expect(await overflowX(page), `配るものつきの小窓 ${w}`).toBeLessThanOrEqual(0);
    await expect(page.locator("h1")).toHaveCount(1);
    await page.keyboard.press("Escape");
  }
});

test("K2019-UI-038 幅（閲覧のみ）：375／768／1440 で、取引先の人の /records と /records/<id> の横のはみ出しが 0", async ({
  page,
}) => {
  const m = await mockRecords(page, {
    ledgers: [{ ...DEALS, can_edit: false }],
    wide: false,
    canAdd: false,
    shared: true,
    roleId: "requester",
  });
  const r = minato(m);
  for (const w of WIDTHS) {
    await openRecords(page, "", w);
    await expect(page.getByText(UI_TEXT.shared)).toBeVisible();
    expect(await overflowX(page), `一覧 ${w}`).toBeLessThanOrEqual(0);
    await openDetail(page, r.id, w);
    await expect(about(page).getByText(UI_TEXT.readOnly)).toBeVisible();
    expect(await overflowX(page), `1 件 ${w}`).toBeLessThanOrEqual(0);
  }
});
