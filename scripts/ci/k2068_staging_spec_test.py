#!/usr/bin/env python3
"""K-2068 の形の試験：staging の統合テスト（apps/e2e/staging/k2068-files-csv.spec.ts と _lib/files-steps.ts）が、本線の画面の字に合っているか・作った物を片づける形か。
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


if __name__ == "__main__":
    unittest.main()
