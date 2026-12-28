// K-2000「まだ無い画面 27 個の下絵の土台」と K-2001〜K-2012（画面 3 つずつ・K-2001 と K-2005 と K-2006 と K-2012 だけ 2 つ・K-2007 と K-2008 と K-2010 は 1 つ）の試験（実 Chrome と、ファイルを読む試験・実装より先に積む）。
//   的：開発用の置き場 /dev/mock/v2（索引）と /dev/mock/v2/v2-<画面>（?state=<状態>）。下絵は本番と同じ部品（components/k・features/V2/<画面>/views.tsx）に
//   仮の値を渡したもの（別の HTML でなく本物と同じ React・決める人 2026-12-26 0:53）。本人の OK が出た画面から、同じ views を本物の道につなぐ。
//   見ること：27 個が全部描ける・幅 375／768／1440 で横のはみ出し 0・部品は見た目だけ（口を呼ばない・生の値を書かない）。
//   テストはチケットを作る人が書き、実装する人は変えない（D-128.125）
//   2026-12-27 決める人：持ち出す機能は作らない（「全部なしで」）。画面 export を範囲から外した：36 個 → 35 個・K-2005 は import と account-close の 2 つ。
//   2026-12-27 決める人：別の AI社員は置かない。運営が管理するスキルを自分の AI で使う形にする。v2-ai-staff・v2-ai-staff-detail を外し v2-skills を足した：35 個 → 34 個・K-2006 は skills と clone-thread の 2 つ。
//   2026-12-27 決める人：「覚え直させる」（v2-automation-repair）はユーザーの側に作らない（スキルは運営が管理し、止まった時に直すのは運営）。34 個 → 33 個・K-2007 は duties と policies の 2 つ。
//   2026-12-27 決める人：担当業務（v2-duties）の画面は作らない（決まった時に回す仕事は、くり返すチケットとしてチケットの側に置き、自分のAI がスキルで実行する）。v2-duties を外し v2-ticket-repeat「チケット（くり返し）」を足した：33 個のまま・K-2007 は ticket-repeat と policies の 2 つ。
//   2026-12-27 決める人：「会社のルール」（v2-policies）の画面はユーザーの側に作らない（言葉で書いたルールは守られる保証が無い。やり方・決まりの文はナレッジに書き、確実に止める物は運営がフックをかける）。33 個 → 32 個・K-2007 は ticket-repeat の 1 つ。
//   2026-12-27 決める人：「自分のAIのルール」（v2-rules）の画面もユーザーの側に作らない（「同じじゃん、自分の AI のルールって。これもいらないでしょ」。中身はナレッジに書く物、止めたい事は運営のフック）。32 個 → 31 個・K-2008 は work-types と layers の 2 つ。
//   2026-12-27 決める人：「業務の型」（v2-work-types）の画面もユーザーの側に作らない（「うん。そうだね。いらないね。」運営が管理するスキルと役目が重なる。やり方はナレッジ、実行はスキル）。31 個 → 30 個・K-2008 は layers の 1 つ。
//   2026-12-27 決める人：「外部サービスの連携」（v2-services）の画面もユーザーの側に作らない（「うん、そうだね、なくすね。その分、ログイン情報とかは取って AI 側で操作できる環境でいいんじゃないの」。サービスとつなぐのは AI の側のコネクタに任せ、Kaname でもう一度つながせない。ログインが要るサービスは、預かったログイン情報で AI が操作する）。30 個 → 25 個・K-2009 は llm-routes と app-setup の 2 つ。
//   2026-12-27 決める人：「できること・できないこと」（v2-security-brief）と「開示資料」（v2-disclosure）の画面もユーザーの側に作らない（「このできることできないことは、なんでいるの？」「うん。開示資料もいらないよね。」。読むだけの頁で操作が無い）。29 個 → 25 個・K-2010 は billing-setup の 1 つ。運営の側の開示（v2-ops-disclosure）はそのまま。
//   2026-12-27 決める人：運営の「公開の審査」（v2-ops-review）の画面も作らない（「何この公開の審査って。」「うん、いらないこれ別に。」。会社が作った物をほかの会社へ公開する出し口が利用者の側に無い）。27 個 → 25 個・K-2011 は ops-audit と ops-catalog の 2 つ。
//   2026-12-27 決める人：運営の「サービス台帳」（v2-ops-services）の画面も今は作らない（「止めている3つを…進めてください」「運営の『サービス台帳』を今はなくす」。フックへ中身を移す作り込みはしない）。26 個 → 25 個・K-2012 は ops-disclosure と ops-llm の 2 つ。
//   2026-12-27 決める人：管理の「取り込み」（v2-import）の画面をなくす（「取り込んだものに関しては、俺からしたらさ、ナレッジになるわけだと思ってるんだけど。」）。ナレッジの画面に「取り込む」を置いた形 v2-knowledge-import「ナレッジ（取り込む）」を足し、顧客リストだけは台帳の画面の「リストを取り込む」に置いた：25 個のまま・K-2005 は account-close と knowledge-import の 2 つ。
//   2026-12-27 決める人：運営のプランの画面は、本体に在る画面（/ops/skills/plans）を土台にした下絵 v2-ops-plans「運営：プラン」として足す（「今の本体の運営画面には、もともとプランを作る所が作ってある。」「プランは配るものではない。」）。25 個 → 26 個・K-2011 は ops-audit と ops-catalog と ops-plans の 3 つ。本体に道が在る画面なので「本物の道はまだ無い」の突き合わせ（MK-003）からは除く。
//   2026-12-27 決める人：ナレッジの取り込みは別の画面にしない（「これさ、普通にナレッジを作成するっていう作成のところに、普通にアップロードするでいいんじゃないの？」）。v2-knowledge-import「ナレッジ（取り込む）」をなくし、本体のナレッジの作成（木の「＋」＝ページかフォルダを足す）の中に「ファイルをアップロードする」を置いた下絵 v2-knowledge-upload「ナレッジ（作成でアップロード）」を足した：26 個のまま・K-2005 は account-close と knowledge-upload の 2 つ。本体に道 /knowledge が在る画面なので「本物の道はまだ無い」の突き合わせ（MK-003）からは除く（24 個）。
//   2026-12-27 決める人：「お知らせ」は「アプリと通知」の状態として出さず、独立した下絵の画面にする（「何アプリと通知っていうところになってるのに、お知らせって出てるし、意味がわかんないんだけど。」）。本体に在る画面 自分の設定 › お知らせ（/notifications）を土台に、届け方に「プッシュ」を足した下絵 v2-notices「お知らせ」を足した：26 個 → 27 個・K-2009 は llm-routes と app-setup と notices の 3 つ。本体に道が在る画面なので「本物の道はまだ無い」の突き合わせ（MK-003）からは除く（24 個のまま）。
//   2026-12-29 決める人：「タスク」の画面（v2-tasks）はやめる（「同じにしとれや。一つまとめろや。で、今日やることっていう形でまとめれるだろうが」）。v2-today を、チケットの画面の「今日やること」の下絵にした：27 個 → 26 個・K-2001 は today と my-progress の 2 つ（K-2037）。
//   2026-12-29：チケットの画面の見え方「カンバン」（D-207.1）の下絵 v2-ticket-board「チケット（カンバン）」を足した：26 個 → 27 個・持ち主は K-2050（1 つ）。本体に道 /tickets が在る画面なので「本物の道はまだ無い」の突き合わせ（MK-003）からは除く。
//     flow.json は書き換えない決まりなので、画面 import・ops-services・ops-review・security-brief・disclosure・services・work-types・rules・policies・ai-staff・ai-staff-detail・automation-repair・duties は「作らないと決めた画面」、flow.json にまだ無い skills・ticket-repeat・knowledge-upload・ops-plans と、本体に在る画面を土台にした notices は「足した画面」として突き合わせる
//     見る中身（全部描ける・はみ出し 0・部品は見た目だけ）は前のまま
import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { expect, test, type Page } from "@playwright/test";
import { isBuilt } from "../../lib/built-routes";

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = join(HERE, "../../../..");
const WEB = join(HERE, "../..");
const V2 = join(WEB, "features/V2");

/** 葉と、その葉が作る画面（11_tickets/K-2001.md〜K-2012.md の screens:） */
const LEAVES: Record<string, readonly string[]> = {
  "K-2001": ["today", "my-progress"],
  "K-2002": ["review", "hypotheses", "goals"],
  "K-2003": ["goal-allocation", "goal-edit", "company-model"],
  "K-2004": ["records", "record-detail", "ledger-def"],
  "K-2005": ["account-close", "knowledge-upload"],
  "K-2006": ["skills", "clone-thread"],
  "K-2007": ["ticket-repeat"],
  "K-2008": ["layers"],
  "K-2009": ["llm-routes", "app-setup", "notices"],
  "K-2010": ["billing-setup"],
  "K-2011": ["ops-audit", "ops-catalog", "ops-plans"],
  "K-2012": ["ops-disclosure", "ops-llm"],
  "K-2050": ["ticket-board"],
};
const ALL = Object.values(LEAVES).flat();
/** 葉が作る画面の数：3 つずつ。K-2001 は 2 つ（「タスク」の画面はやめ、チケットの「今日やること」＝today にまとめた・K-2037）・K-2005 は 2 つ（持ち出す画面を作らない）・K-2006 も 2 つ（人とは別の AI の担い手の 2 画面を作らず、スキルの画面を足した）・K-2009 は 3 つ（外部サービスの連携の画面をユーザーの側に作らず、お知らせ の画面を足した）・K-2010 は 1 つ（できること・できないこと と 開示資料 の画面をユーザーの側に作らない）・K-2008 も 1 つ（自分のAIのルールの画面と業務の型の画面をユーザーの側に作らない）・K-2007 は 1 つ（覚え直させる画面と会社のルールの画面をユーザーの側に作らない。担当業務の画面は作らず、チケット（くり返し）の画面を足した） */
const leafSize = (leaf: string): number =>
  ["K-2007", "K-2008", "K-2010", "K-2050"].includes(leaf)
    ? 1
    : ["K-2001", "K-2005", "K-2006", "K-2012"].includes(leaf)
      ? 2
      : 3;
/** 作らないと決めた画面（flow.json には残るが、下絵にも本物の道にも置かない）：export＝持ち出す・ai-staff と ai-staff-detail＝人とは別の AI の担い手・automation-repair＝覚え直させる（止まったスキルを直すのは運営）・duties＝担当業務（くり返すチケットとしてチケットの側に置く）・policies＝会社のルール（やり方・決まりの文はナレッジ、確実に止める物は運営のフック）・rules＝自分のAIのルール（中身はナレッジ、止めたい事は運営のフック）・work-types＝業務の型（やり方はナレッジ、実行は運営が管理するスキル）・services＝外部サービスの連携（つなぐのは AI の側のコネクタ、ログインが要るサービスは預けたログイン情報で AI が操作する）（決める人 2026-12-27） */
/** security-brief＝できること・できないこと、disclosure＝開示資料 も作らない（決める人 2026-12-27：読むだけの頁で操作が無い） */
/** ops-review＝運営の公開の審査、ops-services＝運営のサービス台帳 も作らない（決める人 2026-12-27） */
/** import＝管理の取り込み も作らない（決める人 2026-12-27：取り込んだ物はナレッジになる。入口はナレッジの作成の中の「ファイルをアップロードする」と台帳の「リストを取り込む」） */
/** tasks＝「タスク」も作らない（決める人 2026-12-29：チケットの画面の「今日やること」にまとめた・D-202.1・K-2037） */
const DROPPED: readonly string[] = [
  "tasks",
  "export",
  "ai-staff",
  "ai-staff-detail",
  "automation-repair",
  "duties",
  "policies",
  "rules",
  "work-types",
  "services",
  "security-brief",
  "disclosure",
  "ops-review",
  "ops-services",
  "import",
];
/** 足した画面（flow.json にはまだ無いが、下絵に置く）：skills＝運営が管理するスキルを自分のAI で使う・ticket-repeat＝くり返すチケット・knowledge-upload＝本体のナレッジの作成の中に「ファイルをアップロードする」を置いた形（本体の /knowledge を土台にした下絵）・ops-plans＝運営のプランの画面（本体の /ops/skills/plans を土台にした下絵）・notices＝自分の設定 › お知らせ に届け方「プッシュ」を足した形（本体の /notifications を土台にした下絵。flow.json に在るが、もう道が在るので「まだ無い画面」には出ない）（決める人 2026-12-27） */
// K-2028：本物の道ができた画面（layers＝K-2013・clone-thread＝K-2015・app-setup＝K-2023）は「まだ無い画面」から外れるので、下絵に残す画面としてここに足す
const ADDED: readonly string[] = [
  "skills",
  "ticket-repeat",
  "knowledge-upload",
  "ops-plans",
  "notices",
  "layers",
  "clone-thread",
  "app-setup",
  // K-2017〜K-2027 で本物の道ができた画面（today＝K-2017 → K-2037 でチケットの「今日やること」・company-model＝K-2020 ほか）
  "today",
  "company-model",
  "records",
  "record-detail",
  "ledger-def",
  "account-close",
  "llm-routes",
  "ops-disclosure",
  "ops-llm",
  // 運営の記録 /ops/audit は K-2033 で本物の道ができた（D-200.16）
  "ops-audit",
  // チケットの見え方の「カンバン」（K-2050・本体は /tickets?view=board）
  "ticket-board",
  // 目標・目標の配分・目標を改訂する は K-2053 で本物の道ができた
  "goals",
  "goal-allocation",
  "goal-edit",
  // 自分の目標・ふりかえり・仮説と施策 は K-2054 で本物の道ができた
  "my-progress",
  "review",
  "hypotheses",
  // 支払い方法を登録する /billing-setup は K-2043 で本物の道ができた（D-206）
  "billing-setup",
];
/** 本体にもう道が在る画面の下絵（本体の画面を土台に、今日足す物だけを足して見せる）。「本物の道はまだ無い」の突き合わせからは除く */
const ON_BUILT: readonly string[] = [
  "ops-plans",
  "knowledge-upload",
  "notices",
  "layers",
  "clone-thread",
  "app-setup",
  "records",
  "record-detail",
  "ledger-def",
  "account-close",
  "skills",
  "ticket-repeat",
  "llm-routes",
  "ops-audit",
  "ops-catalog",
  "ops-disclosure",
  "ops-llm",
  "today",
  "company-model",
  "ticket-board",
  // 目標・目標の配分・目標を改訂する は K-2053 で本物の道ができた
  "goals",
  "goal-allocation",
  "goal-edit",
  // 自分の目標・ふりかえり・仮説と施策 は K-2054 で本物の道ができた
  "my-progress",
  "review",
  "hypotheses",
  "billing-setup",
];

interface Entry {
  id: string;
  screen: string;
  ticket: string;
  route: string;
}
function mockEntries(): Entry[] {
  const src = readFileSync(join(WEB, "app/(dev)/dev/mock/v2/mocks.tsx"), "utf8");
  return [
    ...src.matchAll(/\bid: "(v2-[a-z0-9-]+)", screen: "([a-z0-9-]+)",[^}]*?\bticket: "(K-\d+)", route: "([^"]+)"/g),
  ].map((m) => ({ id: m[1]!, screen: m[2]!, ticket: m[3]!, route: m[4]! }));
}
/** まだ無い画面：画面の定義（flow.json の screens）のうち、app の下に page が無い道（下絵の道 /dev は数えない・作らないと決めた画面は除く） */
function unbuilt(): string[] {
  const flow = JSON.parse(readFileSync(join(ROOT, "05_flow/flow.json"), "utf8")) as {
    screens: { id: string; route: string }[];
  };
  return flow.screens.filter((s) => !isBuilt(s.route) && !DROPPED.includes(s.id)).map((s) => s.id);
}
const walk = (dir: string, ext: string[]): string[] =>
  readdirSync(dir).flatMap((n) => {
    const p = join(dir, n);
    return statSync(p).isDirectory() ? walk(p, ext) : ext.some((e) => n.endsWith(e)) ? [p] : [];
  });

async function guard(page: Page) {
  await page.route(/127\.0\.0\.1:38617/, (route) => route.fulfill({ status: 404, body: "" }));
  await page.route(/\/api\//, (route) => route.fulfill({ status: 599, body: "モックは口を呼ばない" }));
}
const overflowX = (page: Page) =>
  page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);

/** 索引から、その画面の全部の状態の道（最初の状態と ?state= の道）を読む */
async function statePaths(page: Page, screen: string): Promise<string[]> {
  await page.goto("/dev/mock/v2");
  const row = page.locator(`li[data-screen="${screen}"]`);
  await expect(row, `索引に ${screen} の行が無い`).toHaveCount(1);
  const hrefs = await row.locator("a").evaluateAll((as) => as.map((a) => a.getAttribute("href") ?? ""));
  expect(hrefs[0], `${screen} の入口`).toBe(`/dev/mock/v2/v2-${screen}`);
  return hrefs;
}

// ---- ファイルの突き合わせ（ブラウザ不要） ----

test("K2000-MK-001 状態の並びは 27 行で、まだ無い画面 27 個の id とちょうど同じ・持ち主は K-2001〜K-2012 に 3 つずつ（K-2001 と K-2005 と K-2006 と K-2012 だけ 2 つ・K-2007 と K-2008 と K-2010 は 1 つ）と K-2050 に 1 つ・画面ごとに features/V2/<画面>/mock.tsx が在る", () => {
  const es = mockEntries();
  expect(es.length).toBe(27);
  expect(es.map((e) => e.id)).toEqual(es.map((e) => `v2-${e.screen}`));
  expect([...es.map((e) => e.screen)].sort()).toEqual([...ALL].sort());
  expect(
    [...es.map((e) => e.screen)].sort(),
    "まだ無い画面（flow.json に在り page が無い道）＋足した画面と合わない",
  ).toEqual([...unbuilt(), ...ADDED].sort());
  const bad = es.filter((e) => !(LEAVES[e.ticket] ?? []).includes(e.screen)).map((e) => `${e.id}：持ち主 ${e.ticket}`);
  expect(bad, bad.join("\n")).toEqual([]);
  for (const [leaf, ids] of Object.entries(LEAVES)) expect(ids.length, leaf).toBe(leafSize(leaf));
  const dropped = DROPPED.filter((s) => es.some((e) => e.screen === s) || existsSync(join(V2, s)));
  expect(dropped, `作らないと決めた画面が下絵に在る：${dropped.join("・")}`).toEqual([]);
  const missing = ALL.filter((s) => !existsSync(join(V2, s, "mock.tsx")) || !existsSync(join(V2, s, "views.tsx")));
  expect(missing, `features/V2 に中身が無い画面：${missing.join("・")}`).toEqual([]);
});

test("K2000-MK-003 道の一覧：/dev/mock/v2 と /dev/mock/v2/v2-today が作った道で、残りの本物の道はまだ無い（本体の画面を土台にした物と、本物の道ができた物＝ON_BUILT は除く）", () => {
  expect(isBuilt("/dev/mock/v2")).toBe(true);
  expect(isBuilt("/dev/mock/v2/v2-today")).toBe(true);
  const built = mockEntries()
    .filter((e) => !ON_BUILT.includes(e.screen) && isBuilt(e.route))
    .map((e) => e.route);
  expect(built, `本物の道に置いた画面：${built.join("・")}`).toEqual([]);
});

test("K2000-MK-004 部品は見た目だけ：features/V2 の .tsx は口を呼ばない（fetch・lib/api・useRouter・lib/auth・useQuery）・生の色や大きさを書かない（style=・#色・px）", () => {
  const files = walk(V2, [".tsx", ".ts"]);
  expect(files.length, "部品のファイルが 81 に満たない（27 画面 × views・sample・mock）").toBeGreaterThanOrEqual(81);
  const bad: string[] = [];
  for (const f of files) {
    const src = readFileSync(f, "utf8")
      .replace(/\/\*[\s\S]*?\*\//g, "")
      .replace(/^\s*\/\/.*$/gm, "")
      .replace(/\((?:max|min)-width: \d+px\)/g, ""); // 幅の区切り（@media と同じ・正本の決まりの外）は生の値に数えない
    if (/\bfetch\(|lib\/api|useRouter|from "@\/lib\/auth|useQuery|useMutation/.test(src)) bad.push(`${f}：口を呼ぶ`);
    if (/style=\{|#[0-9a-fA-F]{3,6}\b|\b\d+px\b/.test(src)) bad.push(`${f}：生の値`);
  }
  expect(bad, bad.join("\n")).toEqual([]);
});

// ---- 実 Chrome ----

test("K2000-MK-002 索引 /dev/mock/v2 に 27 個の画面の入口（最初の状態）が全部出る", async ({ page }) => {
  await guard(page);
  await page.goto("/dev/mock/v2");
  await expect(page.locator("a[data-entry]")).toHaveCount(27);
  const hrefs = await page.locator("a[data-entry]").evaluateAll((as) => as.map((a) => a.getAttribute("href") ?? ""));
  expect([...hrefs].sort()).toEqual(ALL.map((s) => `/dev/mock/v2/v2-${s}`).sort());
});

for (const [leaf, screens] of Object.entries(LEAVES)) {
  const no = leaf.replace("-", "");

  test(`${no}-MK-001 ${screens.join("・")} の全部の状態が開ける（200・画面の見出し h1 が 1 つ見える・ブラウザの誤りが 0）`, async ({
    page,
  }) => {
    test.setTimeout(180_000);
    await guard(page);
    const errors: string[] = [];
    page.on("pageerror", (e) => errors.push(e.message));
    await page.setViewportSize({ width: 1440, height: 900 });
    for (const screen of screens) {
      for (const path of await statePaths(page, screen)) {
        const res = await page.goto(path);
        expect(res?.status(), `${path} を開けない`).toBe(200);
        await expect(page.locator(`[data-mock="v2-${screen}"]`), path).toBeVisible();
        await expect(page.locator("h1:visible"), `${path} の見出し`).toHaveCount(1);
        expect(errors, `${path}：${errors.join(" ／ ")}`).toEqual([]);
      }
    }
  });

  test(`${no}-MK-002 ${screens.join("・")} の最初の状態は、幅 375／768／1440 で横のはみ出しが 0`, async ({ page }) => {
    test.setTimeout(180_000);
    await guard(page);
    for (const screen of screens) {
      for (const width of [375, 768, 1440]) {
        await page.setViewportSize({ width, height: width === 375 ? 812 : 900 });
        const res = await page.goto(`/dev/mock/v2/v2-${screen}`);
        expect(res?.status(), `${screen} を開けない`).toBe(200);
        await expect(page.locator(`[data-mock="v2-${screen}"]`)).toBeVisible();
        await page.evaluate(() => document.fonts.ready);
        expect(await overflowX(page), `${screen} 幅 ${width} の横のはみ出し`).toBeLessThanOrEqual(0);
      }
    }
  });
}
