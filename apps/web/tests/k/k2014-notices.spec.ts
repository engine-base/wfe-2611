// K-2014「自分の設定 › お知らせ（/notifications）を下絵 v2-notices の形で今ある口につなぐ」の画面の試験（実 Chrome・実装より先に積む）。
//   正の絵：/dev/mock/v2/v2-notices（default＝ワークスペースが 1 つ・届け方 3 つ・出来事 9 行、multi＝3 つのタブ）。
//   ログイン・外枠・役は本物。getMe は f10-ops-kit、知らせの 3 口はこの試験の中で網の手前で差し替える（今の口の答え＝push 無しの 7 つ と、
//   プッシュを返す口の答え＝push つきの 9 つ の 2 つの形）。保存は口の答えと、開き直した読み直しで確かめる（画面の見た目から推さない）。
//   行 ID は 11_tickets/K-2014.md の表。テストはチケットを作る人が書き、実装する人は変えない（D-128.125）
import { expect, test, type Locator, type Page, type Request, type Route } from "@playwright/test";
import { isBuilt } from "../../lib/built-routes";
import { signupViaApi } from "../_lib/api";
import { expectArrived } from "../_lib/arrive";
import { expectDisabled } from "../_lib/hydrated";
import { F10_PAIRS, WS_NAME, openAt, overflowX, toast } from "./f10-kit";
import { KYOTO_ID, SOLO_ID, WS_ID, err, me, mockOps, ok, type Me, type Reply } from "./f10-ops-kit";
import { WIDTHS } from "./kit";
import { MATCH_WIDTHS, matchMock } from "./stage2-match";

const PATH = "/notifications";
const SEC = 'section[aria-labelledby="notify-title"]';
const APP_PATH = "/settings/app";
const ROW_FAIL = "保存できませんでした。もう一度、押してください";
const TOP_FAIL = "保存できませんでした。通信を確かめて、もう一度押してください";
const COPY = "この設定をほかのワークスペースにも写す";

type Ch = "ベル" | "メール" | "プッシュ";
const exactText = (s: string) => new RegExp(`^\\s*${s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\s*$`);
/** 頁の本文（ワークスペースが 1 つの時はタブの面が無いので、区画そのもの） */
const body = (page: Page): Locator => page.locator(SEC);
/** タブが在る時の、いま見ている面だけ（閉じる途中の前の面は inert で残る・k843-notify.spec.ts と同じ形） */
const panel = (page: Page): Locator => page.getByRole("tabpanel").and(page.locator(":not([inert])"));
const rows = (page: Page, root: Locator = body(page)): Locator => root.locator(".k-set-row");
const evRow = (page: Page, name: string, root?: Locator): Locator =>
  rows(page, root).filter({ has: page.locator(".k-set-name").filter({ hasText: exactText(name) }) });
const box = (page: Page, row: string, ch: Ch, root?: Locator): Locator =>
  evRow(page, row, root).getByLabel(ch, { exact: true });
const tab = (page: Page, name: string): Locator => page.getByRole("tab", { name, exact: true });
const copyBtn = (page: Page): Locator => page.getByRole("button", { name: COPY, exact: true });
const copyDlg = (page: Page): Locator => page.getByRole("dialog", { name: COPY, exact: true });

/** 出来事：key・画面の名前・ベル・メール・プッシュ（下絵 sample.ts と同じ値） */
const EVENTS = [
  ["approval_waiting", "承認を待っている", true, true, true],
  ["mentioned", "@ で呼ばれた・担当か承認するチケットに書き込みがあった", true, true, true],
  ["handed_over", "渡された・配られた", true, true, true],
  ["clone_stopped", "分身が止まった・落ちて直せない", true, true, true],
  ["clone_finished", "分身が実行を終えた", true, false, false],
  ["ticket_changed", "自分が担当・承認するチケットが動いた", true, false, false],
  ["new_device", "新しい端末で入った", true, true, true],
  ["notice", "運営からのお知らせ", true, true, true],
  ["inquiry", "問い合わせに返答が来た", true, true, false],
] as const;
const NAMES7 = EVENTS.slice(0, 7).map((e) => e[1]);
const NAMES9 = EVENTS.map((e) => e[1]);

interface Ev {
  key: string;
  bell: boolean;
  mail: boolean;
  fixed: boolean;
  push?: boolean;
}
interface Settings {
  workspace_id: string;
  email_digest: boolean;
  quiet_hours: { night: { start: string; end: string } | null; off_days: string[]; holidays: boolean };
  paused_until: string | null;
  urgent_override: string[];
  events: Ev[];
}
/** 口の答え。push 偽＝今の口（7 つ・push の鍵が無い）、真＝プッシュを返す口（9 つ・全部に push）。順は決まった順と違えて返す */
const settingsOf = (id: string, push: boolean, o: Partial<Settings> = {}): Settings => ({
  workspace_id: id,
  email_digest: true,
  quiet_hours: { night: { start: "20:00", end: "08:00" }, off_days: ["sat", "sun"], holidays: false },
  paused_until: null,
  urgent_override: ["approval_due_today", "clone_stopped"],
  events: [...(push ? EVENTS : EVENTS.slice(0, 7))]
    .reverse()
    .map(([key, , bell, mail, p]) => ({ key, bell, mail, fixed: key === "new_device", ...(push ? { push: p } : {}) })),
  ...o,
});

type NOp = "get" | "patch" | "copy";
interface NCall {
  op: NOp;
  ws: string;
  body: Record<string, unknown> | null;
}
interface NApi {
  calls: NCall[];
  count: (op: NOp, ws?: string) => number;
  last: (op: NOp) => NCall | undefined;
  queue: (op: NOp, ...r: Reply[]) => void;
  hold: (op: NOp) => () => void;
  state: Map<string, Settings>;
}
/** 知らせの 3 口の入れ物：保存は中の状態を書き換え、読み直すと新しい値が返る */
async function mockNotices(page: Page, push: boolean, first: Partial<Settings> = {}): Promise<NApi> {
  const state = new Map<string, Settings>(
    [WS_ID, SOLO_ID, KYOTO_ID].map((id) => [id, settingsOf(id, push, id === WS_ID ? first : {})]),
  );
  const calls: NCall[] = [];
  const queues = new Map<NOp, Reply[]>();
  const holds = new Map<NOp, Promise<void>>();
  await page.route(/\/api\/v1\/me\/notification-settings/, async (route: Route, req: Request) => {
    const url = new URL(req.url());
    const op: NOp = req.method() === "GET" ? "get" : url.pathname.endsWith("/copy") ? "copy" : "patch";
    const sent = op === "get" ? null : ((req.postDataJSON() as Record<string, unknown> | null) ?? null);
    const ws = String(
      op === "get" ? url.searchParams.get("workspace_id") : (sent?.["workspace_id"] ?? sent?.["from_workspace_id"]),
    );
    calls.push({ op, ws, body: sent });
    const held = holds.get(op);
    if (held) await held;
    const queued = queues.get(op)?.shift();
    let r: Reply;
    if (queued) r = queued;
    else if (op === "get") r = ok(state.get(ws));
    else if (op === "patch") {
      const cur = state.get(ws)!;
      const evs = (sent?.["events"] as Ev[] | undefined) ?? [];
      const next: Settings = {
        ...cur,
        ...(sent?.["quiet_hours"] ? { quiet_hours: sent["quiet_hours"] as Settings["quiet_hours"] } : {}),
        events: cur.events.map((e) => ({ ...e, ...(evs.find((x) => x.key === e.key) ?? {}) })),
      };
      state.set(ws, next);
      r = ok(next);
    } else {
      const to = (sent?.["to_workspace_ids"] as string[]) ?? [];
      for (const id of to) state.set(id, { ...state.get(ws)!, workspace_id: id });
      r = ok({ copied_to: to }, 201);
    }
    await route.fulfill({ status: r.status, contentType: "application/json", body: JSON.stringify(r.body) });
  });
  return {
    calls,
    state,
    count: (op, ws) => calls.filter((c) => c.op === op && (!ws || c.ws === ws)).length,
    last: (op) => calls.filter((c) => c.op === op).at(-1),
    queue: (op, ...r) => void queues.set(op, [...(queues.get(op) ?? []), ...r]),
    hold: (op) => {
      let open = () => {};
      holds.set(op, new Promise<void>((res) => (open = res)));
      return () => open();
    },
  };
}

/** 入っているワークスペースが今の会社の 1 つだけの人 */
const oneWs = (): Me => {
  const m = me();
  return { ...m, workspaces: m.workspaces.filter((w) => w.current) };
};

let owner: Awaited<ReturnType<typeof signupViaApi>>;
test.beforeAll(async () => {
  owner = await signupViaApi(WS_NAME);
});

interface StartOpts {
  /** 真＝ワークスペースが 1 つ（既定）・偽＝3 つ */
  single?: boolean;
  /** 真＝プッシュを返す口（既定）・偽＝今の口 */
  push?: boolean;
  first?: Partial<Settings>;
  width?: number;
  /** 開く前に口へ積む答え */
  before?: (nt: NApi) => void;
}
async function start(page: Page, o: StartOpts = {}) {
  const mk = await mockOps(page, (o.single ?? true) ? { me: oneWs() } : {});
  const nt = await mockNotices(page, o.push ?? true, o.first);
  o.before?.(nt);
  await openAt(page, owner.token, PATH, o.width ?? 1440);
  await expect(page.locator(SEC)).toBeVisible();
  // 読み込み中も見出しと本文の区画は出る（K-1405）。区画の中の棒が消えてから進む
  await expect(page.locator(".k-page-loading-body")).toHaveCount(0);
  return { mk, nt };
}

// ---------------------------------------------------------------- ワークスペースの数
test("K2014-UI-001 ワークスペースが 1 つ：h1「お知らせ」が 1 つ・タブ 0・「ワークスペースごとに決める」0・写すボタン 0・出来事 7 行・今の会社の workspace_id で 1 回読む", async ({
  page,
}) => {
  const { nt } = await start(page, { push: false });
  await expect(page.getByRole("heading", { level: 1 })).toHaveCount(1);
  await expect(page.locator(SEC).getByRole("heading", { level: 1, name: "お知らせ", exact: true })).toBeVisible();
  await expect(evRow(page, NAMES7[0]!)).toBeVisible();
  await expect(page.getByRole("tab")).toHaveCount(0);
  await expect(page.getByRole("tablist")).toHaveCount(0);
  await expect(page.locator(SEC).getByText("ワークスペースごとに決める", { exact: true })).toHaveCount(0);
  await expect(copyBtn(page)).toHaveCount(0);
  for (const n of NAMES7) await expect(evRow(page, n)).toHaveCount(1);
  await expect(page.locator('.k-me-sub a[aria-current="page"]')).toHaveText("お知らせ");
  await expect.poll(() => nt.count("get")).toBe(1);
  await expect.poll(() => nt.calls[0]?.ws).toBe(WS_ID);
});

test("K2014-UI-002 3 つに入っている：タブが会社の順に 3 つ・今の会社が選ばれている・「ワークスペースごとに決める」・写すボタンは押せる形", async ({
  page,
}) => {
  await start(page, { single: false, push: false });
  await expect(page.getByRole("tab")).toHaveText(["株式会社ENGINE BASE", "高本 聖斗（個人）", "京蟻システム株式会社"]);
  await expect(tab(page, "株式会社ENGINE BASE")).toHaveAttribute("aria-selected", "true");
  await expect(page.locator(SEC).getByText("ワークスペースごとに決める", { exact: true })).toBeVisible();
  await expect(copyBtn(page)).toBeVisible();
  await expect(copyBtn(page)).not.toHaveAttribute("aria-disabled", "true");
});

// ---------------------------------------------------------------- 口の答えの形（プッシュを口に足す葉が入るまで・入った後）
test("K2014-UI-003 口の答えに push が無い間：箱はベル・メールの 2 つ（プッシュ 0）・字と注とまとめは今までどおり「メール」", async ({
  page,
}) => {
  await start(page, { push: false });
  await expect(rows(page).locator(".k-set-name").first()).toHaveText(NAMES7[0]!);
  for (const n of NAMES7) {
    await expect(box(page, n, "ベル")).toHaveCount(1);
    await expect(box(page, n, "メール")).toHaveCount(1);
  }
  await expect(body(page).getByLabel("プッシュ", { exact: true })).toHaveCount(0);
  await expect(evRow(page, "運営からのお知らせ")).toHaveCount(0);
  await expect(evRow(page, "問い合わせに返答が来た")).toHaveCount(0);
  await expect(body(page)).toContainText("受け箱（ベル）とメール（まとめて）");
  await expect(body(page)).toContainText("デスクトップとスマホへの知らせは後のフェーズ");
  await expect(body(page)).toContainText("毎日 20:00〜翌 8:00 と、土・日 は一日中、メールを送りません");
  await expect(body(page)).not.toContainText("メールとプッシュ");
});

test("K2014-UI-004 口の答えが 9 つ・全部に push：9 行が決まった順・3 つの箱は答えの値・「新しい端末で入った」の 3 つは押せない・字と注とまとめは「プッシュ」つき", async ({
  page,
}) => {
  await start(page);
  await expect(rows(page).locator(".k-set-name").first()).toHaveText(NAMES9[0]!);
  for (const [, name, bell, mail, push] of EVENTS) {
    for (const [ch, on] of [
      ["ベル", bell],
      ["メール", mail],
      ["プッシュ", push],
    ] as const) {
      if (on) await expect(box(page, name, ch), `${name} ${ch}`).toBeChecked();
      else await expect(box(page, name, ch), `${name} ${ch}`).not.toBeChecked();
    }
  }
  const order = await rows(page)
    .locator(".k-set-name")
    .evaluateAll((els) => els.map((e) => (e.textContent ?? "").trim()));
  expect(order.filter((t) => (NAMES9 as readonly string[]).includes(t))).toEqual([...NAMES9]);
  for (const ch of ["ベル", "メール", "プッシュ"] as const) await expectDisabled(box(page, "新しい端末で入った", ch));
  await expect(evRow(page, "運営からのお知らせ")).toContainText("障害・メンテナンス");
  await expect(body(page)).toContainText("受け箱（ベル）・メール（まとめて）・プッシュ（アプリ）");
  await expect(body(page)).toContainText("プッシュは、アプリを入れて通知を許可した端末に届く");
  await expect(body(page)).toContainText("毎日 20:00〜翌 8:00 と、土・日 は一日中、メールとプッシュを送りません");
});

// ---------------------------------------------------------------- 押したら保存
test("K2014-UI-005 届け方 3 つで「分身が実行を終えた」のプッシュを押す：1 回送る・体は決まった形・開き直して読み直しても真", async ({
  page,
}) => {
  const { nt } = await start(page);
  await box(page, "分身が実行を終えた", "プッシュ").click();
  await expect.poll(() => nt.count("patch")).toBe(1);
  await expect
    .poll(() => nt.last("patch")?.body)
    .toEqual({
      workspace_id: WS_ID,
      events: [{ key: "clone_finished", bell: true, mail: false, push: true }],
    });
  await expect(box(page, "分身が実行を終えた", "プッシュ")).toBeChecked();
  await page.reload();
  await expect(evRow(page, "分身が実行を終えた")).toBeVisible();
  await expect.poll(() => nt.count("get")).toBe(2);
  await expect(box(page, "分身が実行を終えた", "プッシュ")).toBeChecked();
  await expect(box(page, "分身が実行を終えた", "メール")).not.toBeChecked();
});

test("K2014-UI-006 届け方 2 つでメールを押す：体は { workspace_id, events: [{ key, bell, mail }] } だけ（push・ほかの欄を送らない）", async ({
  page,
}) => {
  const { nt } = await start(page, { push: false });
  await box(page, "分身が実行を終えた", "メール").click();
  await expect.poll(() => nt.count("patch")).toBe(1);
  await expect
    .poll(() => nt.last("patch")?.body)
    .toEqual({
      workspace_id: WS_ID,
      events: [{ key: "clone_finished", bell: true, mail: true }],
    });
  await expect(box(page, "分身が実行を終えた", "メール")).toBeChecked();
});

test("K2014-UI-007 保存の失敗：503 は箱が戻り行の補足と上の赤い箱・次の成功で両方消える。409 E-ME-040 は戻して赤い箱に口の文", async ({
  page,
}) => {
  const { nt } = await start(page);
  const name = "問い合わせに返答が来た";
  nt.queue("patch", err(503, "E-PAGE-003"));
  await box(page, name, "プッシュ").click();
  await expect(page.getByText(TOP_FAIL, { exact: true })).toBeVisible();
  await expect(evRow(page, name)).toContainText(ROW_FAIL);
  await expect(box(page, name, "プッシュ")).not.toBeChecked();
  await box(page, name, "プッシュ").click();
  await expect.poll(() => nt.count("patch")).toBe(2);
  await expect(box(page, name, "プッシュ")).toBeChecked();
  await expect(page.getByText(TOP_FAIL, { exact: true })).toHaveCount(0);
  await expect(evRow(page, name)).not.toContainText(ROW_FAIL);

  nt.queue("patch", err(409, "E-ME-040", { message: "この知らせは安全のため止められません" }));
  await box(page, "渡された・配られた", "プッシュ").click();
  await expect(page.getByText("この知らせは安全のため止められません", { exact: false })).toBeVisible();
  await expect(box(page, "渡された・配られた", "プッシュ")).toBeChecked();
  await expect(evRow(page, "渡された・配られた")).not.toContainText(ROW_FAIL);
});

test("K2014-UI-008 二度押し：答えを待つ間その行の 3 つの箱は押せず、続けて押しても口は 1 回", async ({ page }) => {
  const { nt } = await start(page);
  const name = "分身が実行を終えた";
  const release = nt.hold("patch");
  await box(page, name, "プッシュ").click();
  for (const ch of ["ベル", "メール", "プッシュ"] as const) await expectDisabled(box(page, name, ch));
  await box(page, name, "プッシュ").click({ force: true });
  await box(page, name, "メール").click({ force: true });
  release();
  await expect(box(page, name, "プッシュ")).toBeEnabled();
  await expect(box(page, name, "プッシュ")).toBeChecked();
  await expect.poll(() => nt.count("patch")).toBe(1);
});

test("K2014-UI-009 保存の口が 401：入り直し（/login）へ送られる・口は 1 回・赤い箱は出ない", async ({ page }) => {
  const { nt } = await start(page);
  nt.queue("patch", err(401, "E-PAGE-002"));
  await box(page, "分身が実行を終えた", "プッシュ").click();
  await expectArrived(page, /\/login/);
  await expect.poll(() => nt.count("patch")).toBe(1);
  await expect(page.getByText(TOP_FAIL, { exact: true })).toHaveCount(0);
});

// ---------------------------------------------------------------- 読めない
test("K2014-UI-010 ワークスペースが 1 つで読みが 503：文と［もう一度読む］・h1 は 1 つ・押すと出来事が出る（口 2 回）", async ({
  page,
}) => {
  const { nt } = await start(page, { before: (n) => n.queue("get", err(503, "E-PAGE-003")) });
  await expect(body(page)).toContainText("Kaname の調子が悪くなっています");
  await expect(page.getByRole("heading", { level: 1 })).toHaveCount(1);
  await expect(rows(page)).toHaveCount(0);
  await body(page).getByRole("button", { name: "もう一度読む", exact: true }).click();
  await expect(evRow(page, NAMES9[0]!)).toBeVisible();
  await expect.poll(() => nt.count("get", WS_ID)).toBe(2);
});

test("K2014-UI-011 ワークスペースが 1 つで読みが 404（抜けた後）：E-PAGE-001 の文・出来事の行は 0", async ({
  page,
}) => {
  await start(page, { before: (n) => n.queue("get", err(404, "E-PAGE-001")) });
  await expect(body(page)).toContainText("見つかりませんでした。消されたか、見る権限が無いかもしれません");
  await expect(rows(page)).toHaveCount(0);
  await expect(page.getByRole("heading", { level: 1 })).toHaveCount(1);
});

// ---------------------------------------------------------------- 入口・幅・下絵
test("K2014-UI-012 注の「アプリと通知」：道 /settings/app が無い間は字だけ（リンク 0）・在ればリンク 1 つで href は /settings/app", async ({
  page,
}) => {
  await start(page);
  await expect(body(page)).toContainText("端末の状態は アプリと通知 で見る");
  const link = body(page).getByRole("link", { name: "アプリと通知", exact: true });
  if (isBuilt(APP_PATH)) {
    await expect(link).toHaveCount(1);
    await expect(link).toHaveAttribute("href", APP_PATH);
  } else await expect(link).toHaveCount(0);
});

test("K2014-UI-013 幅 320・375・768・1024・1440（1 つ・届け方 3 つ・9 行）：横のはみ出し 0（数値）・幅 375 で最後の行のプッシュが見えて押せる", async ({
  page,
}) => {
  for (const w of WIDTHS) {
    await page.unrouteAll({ behavior: "ignoreErrors" });
    const { nt } = await start(page, { width: w });
    await expect(evRow(page, NAMES9[8]!)).toBeVisible();
    expect(await overflowX(page), `幅 ${w}`).toBe(0);
    if (w === 375) {
      await expect(box(page, NAMES9[8]!, "プッシュ")).toBeVisible();
      await box(page, NAMES9[8]!, "プッシュ").click();
      await expect.poll(() => nt.count("patch")).toBe(1);
      await expect(box(page, NAMES9[8]!, "プッシュ")).toBeChecked();
    }
  }
});

const PAIRS = F10_PAIRS.filter((p) => ["sub", "h1", "card", "row-set"].includes(p.name));
for (const w of MATCH_WIDTHS) {
  test(`K2014-UI-014 幅 ${w}：下絵 v2-notices（ワークスペースが 1 つ・届け方 3 つ）と、自分の設定のメニュー・見出し・箱・行の位置と大きさと字が同じ`, async ({
    browser,
  }) => {
    const { bad, rows: compared } = await matchMock(
      browser,
      "v2-notices",
      w,
      async (page) => {
        await start(page, { width: w });
        await expect(evRow(page, NAMES9[8]!)).toBeVisible();
      },
      { pairs: PAIRS, base: "/dev/mock/v2" },
    );
    expect(compared.length, "比べた役が 1 つも無い").toBeGreaterThan(1);
    expect(bad, bad.join("\n")).toEqual([]);
  });
}

// ---------------------------------------------------------------- 揺れ・口の数・時間
test("K2014-UI-015 キーボード：プッシュの箱に焦点を置いて Space → 箱が替わる・口は 1 回", async ({ page }) => {
  const { nt } = await start(page);
  const target = box(page, "自分が担当・承認するチケットが動いた", "プッシュ");
  await target.focus();
  await expect(target).toBeFocused();
  await page.keyboard.press("Space");
  await expect.poll(() => nt.count("patch")).toBe(1);
  await expect
    .poll(() => nt.last("patch")?.body)
    .toEqual({
      workspace_id: WS_ID,
      events: [{ key: "ticket_changed", bell: true, mail: false, push: true }],
    });
  await expect(target).toBeChecked();
});

test("K2014-UI-016 二重の口なし：StrictMode でも getMe は 1 回・読みは 1 回・保存のあとに読み直さない", async ({
  page,
}) => {
  const { mk, nt } = await start(page);
  await expect(evRow(page, NAMES9[0]!)).toBeVisible();
  await box(page, "分身が実行を終えた", "プッシュ").click();
  await expect.poll(() => nt.count("patch")).toBe(1);
  await expect(box(page, "分身が実行を終えた", "プッシュ")).toBeEnabled();
  await expect.poll(() => mk.count("me")).toBe(1);
  await expect.poll(() => nt.count("get")).toBe(1);
});

const JST = 9 * 60 * 60 * 1000;
const tomorrow8Jst = (): string => {
  const t = new Date(Date.now() + JST);
  return new Date(Date.UTC(t.getUTCFullYear(), t.getUTCMonth(), t.getUTCDate() + 1, 8) - JST).toISOString();
};
test("K2014-UI-017 いま止めている：明日の 8:00 なら帯「明日の朝まで」と「メールとプッシュは止まっています」・過ぎた時刻なら帯を出さない", async ({
  page,
}) => {
  await start(page, { first: { paused_until: tomorrow8Jst() } });
  await expect(body(page)).toContainText("いま止めています ・ 明日の朝まで");
  await expect(body(page)).toContainText("メールとプッシュは止まっています。受け箱にはたまります");

  await page.unrouteAll({ behavior: "ignoreErrors" });
  await start(page, { first: { paused_until: new Date(Date.now() - 60_000).toISOString() } });
  await expect(evRow(page, NAMES9[0]!)).toBeVisible();
  await expect(body(page)).not.toContainText("いま止めています");
});

test("K2014-UI-018 ワークスペースが 1 つ・届け方 3 つで「土」を外す：quiet_hours を 1 回送る・まとめは「メールとプッシュ」", async ({
  page,
}) => {
  const { nt } = await start(page);
  await body(page).getByRole("button", { name: "土", exact: true }).click();
  await expect.poll(() => nt.count("patch")).toBe(1);
  await expect
    .poll(() => nt.last("patch")?.body)
    .toEqual({
      workspace_id: WS_ID,
      quiet_hours: { night: { start: "20:00", end: "08:00" }, off_days: ["sun"], holidays: false },
    });
  await expect(body(page)).toContainText("毎日 20:00〜翌 8:00 と、日 は一日中、メールとプッシュを送りません");
});

test("K2014-UI-019 3 つに入っている・届け方 3 つ：替えたタブの workspace_id で 1 回読む・その面も 3 つの箱・写すと 201 で閉じて知らせ", async ({
  page,
}) => {
  const { nt } = await start(page, { single: false });
  await tab(page, "京蟻システム株式会社").click();
  await expect(evRow(page, NAMES9[8]!, panel(page))).toBeVisible();
  await expect.poll(() => nt.count("get", KYOTO_ID)).toBe(1);
  await expect(box(page, NAMES9[8]!, "プッシュ", panel(page))).toHaveCount(1);
  await tab(page, "株式会社ENGINE BASE").click();
  await expect(evRow(page, NAMES9[0]!, panel(page))).toBeVisible();
  await expect.poll(() => nt.count("get", WS_ID)).toBe(1);

  await copyBtn(page).click();
  await expect(copyDlg(page)).toBeVisible();
  await copyDlg(page).getByLabel("京蟻システム株式会社", { exact: true }).check();
  await copyDlg(page).getByRole("button", { name: "写す", exact: true }).click();
  await expect.poll(() => nt.count("copy")).toBe(1);
  await expect.poll(() => nt.last("copy")?.body).toEqual({ from_workspace_id: WS_ID, to_workspace_ids: [KYOTO_ID] });
  await expect(copyDlg(page)).toHaveCount(0);
  await expect(toast(page)).toContainText("1 つのワークスペースに写しました");
});
