#!/usr/bin/env python3
"""K-2068 の形の試験：staging の統合テスト（apps/e2e/staging の k2068-files-csv.spec.ts・k2068-new-features.spec.ts と _lib の files-steps.ts・new-steps.ts・screen-steps.ts）が、本線の画面の字に合っているか・作った物を片づける形か。
staging の試験は手で起こす回だけで流れるので、画面の字が替わっても、片づけが抜けても、ここが無いとどこも赤にならない。行 ID は K2068-FM-NNN。staging にはつながない"""
from __future__ import annotations

import pathlib
import re
import unittest

ROOT = pathlib.Path(__file__).resolve().parents[2]
STAGING = ROOT / "apps" / "e2e" / "staging"
SPEC = STAGING / "k2068-files-csv.spec.ts"
STEPS = STAGING / "_lib" / "files-steps.ts"
TICKET = ROOT / "11_tickets" / "K-2068.md"
WEB = "apps/web/"
# 道具と試験が頼る字（道具の側・画面のコードの道・画面の側の字）。画面の側が替わったら、道具を直す
SCREEN = [
    ('"ファイルを添える"', "features/F6/thread/composer-files.tsx", 'aria-label="ファイルを添える"'),
    ('textarea[name="message_body"]', "features/F6/thread/views.tsx", 'name="message_body"'),
    ('"書き込む"', "features/F6/thread/views.tsx", '"書き込む"}</span>'),
    ("article.k-talk-post", "features/F6/thread/views.tsx", "k-talk-post"),
    ('"この書き込みの操作"', "features/F6/thread/message-menu.tsx", 'MORE_LABEL = "この書き込みの操作"'),
    ('"消す…"', "features/F6/thread/message-menu.tsx", "消す…\n"),
    ("この書き込みを消しますか？", "features/F6/thread/views.tsx", 'title="この書き込みを消しますか？"'),
    ("${f.name}を開く", "components/k/talk/files.tsx", "aria-label={`${f.name}を開く`}"),
    ("${name}を外す", "components/k/talk/files.tsx", "`${f.name}を外す`"),
    ('"ファイルを置く"', "components/k/talk/files.tsx", 'aria-label="ファイルを置く"'),
    ('"ファイルを選ぶ"', "components/k/talk/files.tsx", "ファイルを選ぶ\n"),
    ("ファイルを外しますか", "features/F4/body-edit/body-files.tsx", 'title="ファイルを外しますか"'),
    ('"外す"', "features/F4/body-edit/body-files.tsx", 'confirmLabel="外す"'),
    ('"CSV で取り込む"', "features/F4/ticket-list/list-filter.tsx", "CSV で取り込む\n"),
    ('"CSV で取り込む"', "features/F4/ticket-import/import-dialog.tsx", 'title="CSV で取り込む"'),
    ('"取り込む CSV のファイル"', "features/F4/ticket-import/import-dialog.tsx", 'inputLabel="取り込む CSV のファイル"'),
    ('"次へ"', "features/F4/ticket-import/import-dialog.tsx", 'return "次へ"'),
    ('"中身を確かめる"', "features/F4/ticket-import/import-dialog.tsx", '? "中身を確かめる"'),
    ("${n} 件を取り込む", "features/F4/ticket-import/import-dialog.tsx", "件を取り込む`"),
    ('"入る行"', "features/F4/ticket-import/import-dialog.tsx", 'label="入る行"'),
    ('"入らない行"', "features/F4/ticket-import/import-dialog.tsx", 'label="入らない行"'),
    (".k-dialog-actions", "components/k/dialog.tsx", 'className="k-dialog-actions"'),
]
NEW_SPEC = STAGING / "k2068-new-features.spec.ts"
NEW_STEPS = STAGING / "_lib" / "new-steps.ts"
SCREEN_STEPS = STAGING / "_lib" / "screen-steps.ts"
OPS_STEPS = STAGING / "_lib" / "ops-steps.ts"
ROUTES = ROOT / WEB / "lib" / "built-routes.ts"
NEW_SCREEN = [
    ("まだ目標がありません", "features/V2/goals/views.tsx", 'title="まだ目標がありません"'),
    ("button.k-v2tree-main", "features/V2/goals/tree.tsx", 'className="k-v2tree-main"'),
    ("選んだ行：${title}", "features/V2/goals/tree.tsx", "aria-label={`選んだ行：${node.title}`}"),
    ('"目標を足す"', "app/(work)/goals/goals-screen.tsx", 'title="目標を足す"'),
    ('"目標を足しました"', "app/(work)/goals/use-goals.ts", '"目標を足しました"'),
    ('"目標値"', "features/V2/goals/dialogs.tsx", 'label="目標値"'),
    ('"単位"', "features/V2/goals/dialogs.tsx", 'label="単位"'),
    ('"実績を入れる"', "features/V2/goals/dialogs.tsx", 'title="実績を入れる"'),
    ('input[name="value"]', "features/V2/goals/dialogs.tsx", 'name="value"'),
    ('"台帳を足す"', "features/V2/ledger-def/dialogs.tsx", 'title="台帳を足す"'),
    ('"段階を足す"', "features/V2/ledger-def/dialogs.tsx", ': "段階を足す"}'),
    ('"段階の並び"', "features/V2/ledger-def/views.tsx", 'label="段階の並び"'),
    ('"台帳の形を保存しました"', "app/(work)/settings/ledgers/screen.tsx", '"台帳の形を保存しました"'),
    ("まだ${ledger}がありません", "features/V2/records/to-props.ts", "まだ${ledger.name}がありません"),
    ("${ledger}のカンバン", "features/V2/records/views.tsx", "`${p.ledgerName}のカンバン`"),
    ('"今日やること"', "features/F4/ticket-list/today-body.tsx", 'aria-label="今日やること"'),
    ('"今日やるチケットを選ぶ"', "features/V2/today/today-data.ts", '"今日やるチケットを選ぶ"'),
    ('"今日を確定する"', "features/V2/today/views.tsx", "今日を確定する"),
    ("${title} を今日やる", "features/V2/today/today-table.tsx", "aria-label={`${r.title} を今日やる`}"),
    ('"状態ごとのチケット"', "features/V2/ticket-board/views.tsx", 'label="状態ごとのチケット"'),
    ('"未着手 1 件"', "features/V2/kanban.tsx", "aria-label={`${lane.name} ${mine.length} 件`}"),
    ("table.k-f7-calendar-table", "features/F7/calendar/calendar-grid.tsx", 'className="k-f7-calendar-table"'),
    ("cal_by=span", "features/F7/calendar/calendar-pick.ts", 'cal_by: "span"'),
    ('"問い合わせる"', "features/F12/help/views.tsx", 'title="問い合わせる"'),
    ('"PC をつなぐ"', "features/F3/connect-pc/connect-dialog.tsx", 'title="PC をつなぐ"'),
    ("data-code", "components/k/states.tsx", "data-code"),
]
# 本体の画面のうち、順に開かない物と訳（/dev は本体に出ない）。画面が増えたら、開くか、ここに訳を書く
NOT_OPENED = {
    "ログインの外の画面（登録・ログインは K-418・K-999・K-1102 が通る）": [
        "/", "/help", "/invite/:token", "/invite/confirm/:token", "/legal/:kind", "/login", "/oauth/consent",
        "/password-reset", "/signup", "/verify-email", "/account/email-confirm", "/ops/login", "/ops/setup",
    ],
    "ほかの画面へ送るだけの道": [
        "/ai/chat", "/tasks", "/today", "/workspace/members/groups", "/ops/[...rest]", "/ops/skills/plans",
        "/ops/skills/plans/history", "/ops/skills/plans/mcp", "/ops/skills/plans/new", "/ops/skills/plans/proposals/:id",
    ],
    "先方の人の場所（K-922 が通る）": ["/portal", "/portal/requests/:id", "/portal/requests/new", "/portal/tickets/:id"],
    "はじめの設定の途中だけの画面": ["/onboard/draft", "/onboard/golive", "/onboard/interview", "/onboard/testrun"],
    "先方の人・運営のお知らせ・受信箱に残る物が要る 1 件": ["/requests/:id", "/notices/:id", "/inquiry/:id"],
    "決済の会社の部品を読む": ["/billing-setup"],
}
LIMIT_S = 1440  # 組 1 つの上限の合計（24 分）
WAIT = re.compile(r"\.waitFor(?:Response|Request|URL|Event)?\(")


def read(path: pathlib.Path) -> str:
    return path.read_text(encoding="utf-8")


def code(path: pathlib.Path) -> str:
    """注釈を除いた中身。注釈に書いた説明の字で緑にしない"""
    text = re.sub(r"/\*.*?\*/", "", read(path), flags=re.S)
    return "\n".join(re.sub(r"(^|\s)//.*$", "", ln) for ln in text.splitlines()) + "\n"


def fn_body(text: str, name: str) -> str:
    m = re.search(rf"^(?:export )?(?:async )?function {name}\(.*?\n\}}\n", text, flags=re.S | re.M)
    assert m, f"{name} が在る"
    return m.group(0)


class StagingFilesAndCsv(unittest.TestCase):
    def test_K2068_FM_001_words_are_on_the_screen(self) -> None:
        mine = code(STEPS) + code(SPEC)
        for needle, rel, mark in SCREEN:
            self.assertIn(needle, mine, "道具か試験がこの字を使う")
            self.assertIn(mark, read(ROOT / WEB / rel), f"{rel} に {mark.strip()}")

    def test_K2068_FM_002_real_and_bounded(self) -> None:
        for p in (STEPS, SPEC):
            text = code(p)
            self.assertNotRegex(text, r"\.route\(|waitForTimeout|test\.(skip|fixme|only)\(", f"{p.name}：口を差し替えない・決まった時間を待たない・飛ばさない")
            self.assertNotRegex(text, r"process\.env|mailboxDbUrl|resendKey", f"{p.name}：環境の値と DB の接続を読まない")
            for m in WAIT.finditer(text):
                self.assertRegex(text[m.start() : m.start() + 160], r"timeout: ANSWER_MS", f"{p.name}：待ちに上限が在る")

    def test_K2068_FM_003_everything_is_tidied(self) -> None:
        spec = code(SPEC)
        after = spec.split("test.afterAll(", 1)[1].split("\n});", 1)[0]
        self.assertRegex(after, r"if \(state\) await tidyUp\(", "途中で落ちても片づくよう、afterAll が片づける")
        self.assertRegex(after, r"finally \{\s*await Promise\.all\(contexts", "片づけが落ちてもブラウザは閉じる")
        enter = fn_body(spec, "entered")
        self.assertLess(enter.find("state = await"), enter.find("await createTicket("), "チケットを作る前に、入った状態を持つ")
        self.assertIn("noteUploads(page, uploaded);", fn_body(spec, "device"), "どの頁で上げたファイルも控える")
        tidy = fn_body(code(STEPS), "tidyUp")
        order = [tidy.find(x) for x in ("emptyTicket(", "dropLoose(", "`/tickets/${t.id}`", "toHaveLength(0)", "/attachments/uploads")]
        self.assertNotIn(-1, order, "書き込みとファイル・付いていないファイル・チケット・確かめ・置き場の片づけ")
        self.assertEqual(order, sorted(order), "この順に片づける")
        titles = re.findall(r"const title = `([^`]+)`", spec) + re.findall(r"\$\{t\} 統合テスト", spec)
        self.assertEqual(len(titles), 2)
        self.assertTrue(all("統合テスト" in t for t in titles), "作るチケットの題名に、片づけが見分ける印が在る")

    def test_K2068_FM_004_rows_and_table(self) -> None:
        ids = re.findall(r'(?m)^test\("(K2068-STG-\d+) ', read(SPEC))
        self.assertEqual(ids, ["K2068-STG-01", "K2068-STG-02", "K2068-STG-03", "K2068-STG-04"])
        self.assertEqual(len(re.findall(r"(?m)^test\(", read(SPEC))), len(ids), "どの試験も行 ID で始まる")
        table = read(TICKET)
        for i in ids:
            self.assertRegex(table, rf"(?m)^\| K2068-ST-\d+ \|.*{i}.*\| k2068-files-csv\.spec\.ts \|$", f"{i} がチケットの表に在る")


def opened() -> set[str]:
    """screen-steps.ts が順に開く道（built-routes.ts の形に直す）"""
    text = code(SCREEN_STEPS).replace("${ticket}", "/tickets/:id").replace("path: ticket,", 'path: "/tickets/:id",')
    ops = code(OPS_STEPS)
    for name in ("OPS_PLANS", "OPS_SUPPORT"):
        m = re.search(rf'const {name} = "([^"]+)"', ops)
        assert m, f"{name} が ops-steps.ts に在る"
        text = text.replace(f"path: {name},", f'path: "{m.group(1)}",')
    m = re.search(r"const OPS_TENANT = .*?`([^`]+)`", ops)
    assert m, "OPS_TENANT が ops-steps.ts に在る"
    text = re.sub(r"path: OPS_TENANT\(.*?\), h1", lambda _: f'path: "{m.group(1)}", h1', text)
    found = [a or b for a, b in re.findall(r'\bpath: (?:"([^"]+)"|`([^`]+)`)', text)]
    assert len(found) == len(re.findall(r"\bpath: (?!string)", text)), "道の書き方を全部読めた"
    return {re.sub(r"\$\{[^}]*\}", ":id", p).split("?")[0] for p in found}


class StagingNewFeatures(unittest.TestCase):
    def test_K2068_FM_005_words_are_on_the_screen(self) -> None:
        mine = code(NEW_STEPS) + code(SCREEN_STEPS)
        for needle, rel, mark in NEW_SCREEN:
            self.assertIn(needle, mine, "道具がこの字を使う")
            self.assertIn(mark, read(ROOT / WEB / rel), f"{rel} に {mark}")

    def test_K2068_FM_006_no_screen_is_missing(self) -> None:
        built = {r for r in re.findall(r'(?m)^  "([^"]+)",$', read(ROUTES)) if not r.startswith("/dev/")}
        skipped = [r for group in NOT_OPENED.values() for r in group]
        self.assertEqual(len(skipped), len(set(skipped)))
        self.assertEqual(opened() & set(skipped), set(), "開く画面を、開かない側に書いていない")
        self.assertEqual(opened() | set(skipped), built, "本体の画面は、開くか、開かない訳が在る")

    def test_K2068_FM_007_real_tidied_and_bounded(self) -> None:
        for p in (NEW_STEPS, SCREEN_STEPS, NEW_SPEC):
            text = code(p)
            self.assertNotRegex(text, r"\.route\(|waitForTimeout|test\.(skip|fixme|only)\(", f"{p.name}：口を差し替えない・決まった時間を待たない・飛ばさない")
            self.assertNotRegex(text, r"process\.env|mailboxDbUrl|resendKey|console\.\w+\(", f"{p.name}：環境の値を読まない・字を流さない")
            self.assertNotRegex(text, WAIT, f"{p.name}：待ちは steps.ts の上限つきの物を使う")
        spec = code(NEW_SPEC)
        after = spec.split("test.afterAll(", 1)[1].split("\n});", 1)[0]
        self.assertRegex(after, r"if \(held\) await tidyNew\(", "途中で落ちても afterAll が片づける")
        self.assertRegex(after, r"finally \{\s*await Promise\.all\(contexts", "片づけが落ちてもブラウザは閉じる")
        tidy = fn_body(code(NEW_STEPS), "tidyNew")
        order = [tidy.find(x) for x in ("/records/", "/knowledge_pages/", "/goal-entries/", "/end`", "goalsLeft(page), ", "tidyUp(", "expect(bad")]
        self.assertNotIn(-1, order, "1 件・ナレッジ・実績・目標・確かめ・チケット・まとめ")
        self.assertEqual(order, sorted(order), "この順に片づける")
        ops = spec.split('test("K2068-STG-10', 1)[1]
        marks = [ops.find(x) for x in ("enterOps(", "noteWrites(page)", "checkAll(", "expect(writes")]
        self.assertNotIn(-1, marks)
        self.assertEqual(marks, sorted(marks), "運営の画面を開く前から書く口を数え、最後に 0 と確かめる")
        ids = re.findall(r'(?m)^test\("(K2068-STG-\d+) ', spec)
        self.assertEqual(ids, [f"K2068-STG-{n:02}" for n in range(5, 11)])
        limits = [int(n.replace("_", "")) // 1000 for n in re.findall(r"test\.setTimeout\(([\d_]+)\)", spec)]
        self.assertEqual(len(limits), len(ids), "どの試験にも上限が在る")
        self.assertLessEqual(max(limits), 300, "1 本 5 分以内")
        self.assertLessEqual(sum(limits), LIMIT_S, "1 ファイルで組 1 つに収まる")
        table = read(TICKET)
        for i in ids:
            self.assertRegex(table, rf"(?m)^\| K2068-ST-\d+ \|.*{i}.*\| k2068-new-features\.spec\.ts \|$", f"{i} がチケットの表に在る")

    def test_phone_logs_in_by_itself(self) -> None:
        """口は端末が替わったログインを切る（D-128.120）。どの統合テストも、端末の名乗りを替えた頁に、入った状態を写さない（K-2072）"""
        phones = 0
        for p in sorted(STAGING.glob("*.spec.ts")):
            text = code(p)
            if "userAgent: devices[" not in text:
                continue
            phones += 1
            self.assertIn("await loginWithTwoFactor(", text, f"{p.name}：その端末でログインする")
            for m in re.finditer(r"\{[^{}]*\}", text):
                one = m.group(0)
                carried = "storageState" in one and re.search(r"userAgent|PHONE", one)
                self.assertFalse(carried, f"{p.name}：名乗りを替えた頁に入った状態を写している：{one[:80]}")
        self.assertGreaterEqual(phones, 3, "スマホの形の統合テストが在る")


if __name__ == "__main__":
    unittest.main()
