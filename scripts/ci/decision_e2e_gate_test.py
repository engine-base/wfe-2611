#!/usr/bin/env python3
"""決めと端から端の試験を結ぶ検査（decision_e2e_gate.py）の試験。行は 11_tickets/K-2068.md。

CI の「道具の試験」（.github/ci/new-ci/extra-tools.sh）が *_test.py を差分に依らず全部流す。
K2068-CI-001 が本物の木に検査を当てるので、一覧の漏れはここで赤になる。
"""
from __future__ import annotations

import copy
import json
import sys
import tempfile
import unittest
from pathlib import Path
from typing import Any
from unittest import mock

sys.path.insert(0, str(Path(__file__).resolve().parent))
import decision_e2e_gate as gate  # noqa: E402

ROOT = Path(__file__).resolve().parents[2]
SPEC = "apps/web/tests/k/a.spec.ts"
PHONE = "apps/web/tests/k/phone.spec.ts"
LOG = """
## 100. 前の決め
<!-- decision: D-100
     status: confirmed
     decided_at: 2026-12-16
     summary: 前 -->
| ID | 項目 | 内容 |
|---|---|---|
| D-100.1 | 前の行 | 2026-12-16 に決めた |
| D-100.2 | 後から足した行 | 決める人 2026-12-26 |
## 101. 新しい決め
<!-- decision: D-101
     status: confirmed
     decided_at: 2026-12-27
     summary: 新しい -->
| D-101.1 | 作る | チケットを作れる |
| D-101.2 | 書き方 | 日付の無い行 |
"""
BASE: dict[str, Any] = {
    "items": [
        {"id": "D-100.2", "what": "足した事", "state": "needed", "plan": "P-01"},
        {
            "id": "D-101.1",
            "what": "作る",
            "state": "linked",
            "forms": ["pc"],
            "tests": [{"file": SPEC, "name": "作って残る", "form": "pc"}],
            "fakes": [],
        },
        {"id": "D-101.2", "what": "書き方", "state": "none", "reason": "画面が無い"},
    ],
    "plans": [{"id": "P-01", "title": "足す", "steps": "入る → 足す → 読み直す", "forms": ["pc"], "size": "小"}],
}


class GateTest(unittest.TestCase):
    def setUp(self) -> None:
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        wait = mock.patch.object(gate, "WAITING", frozenset({"D-100.2", "D-101"}))
        wait.start()
        self.addCleanup(wait.stop)
        self.root = Path(tmp.name)
        self.put(gate.LOG, LOG)
        self.put(SPEC, 'test("作って残る", async ({ page }) => {});\n')

    def put(self, rel: str, text: str) -> None:
        path = self.root / rel
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_text(text, encoding="utf-8")

    def errors(self, data: dict[str, Any] | None = None) -> list[str]:
        self.put(gate.LIST, json.dumps(data or BASE, ensure_ascii=False))
        return gate.check(self.root)[0]

    def red(self, part: str, data: dict[str, Any] | None = None) -> None:
        got = self.errors(data)
        self.assertTrue(any(part in e for e in got), f"「{part}」の赤が無い：{got}")

    def changed(self, index: int, **over: Any) -> dict[str, Any]:
        data = copy.deepcopy(BASE)
        data["items"][index] |= over
        return data

    def without(self, index: int) -> dict[str, Any]:
        data = copy.deepcopy(BASE)
        del data["items"][index]
        return data

    def test_real_tree(self) -> None:
        """K2068-CI-001 本物の木で緑"""
        mock.patch.stopall()
        self.assertEqual(gate.check(ROOT)[0], [])

    def test_green(self) -> None:
        """K2068-CI-002 そろっていれば緑・12/26 より前の行は一覧に要らない"""
        self.assertEqual(self.errors(), [])

    def test_missing_decision(self) -> None:
        """K2068-CI-003 決定ログの決めが一覧に無い（新しい節の行・前の節へ後から足した行）"""
        self.red("D-101.2：決定ログに在る決めが、一覧に無い", self.without(2))
        self.red("D-100.2：決定ログに在る決めが、一覧に無い", self.without(0))

    def test_section(self) -> None:
        """K2068-CI-004 節ごと外せるのは試験を置かない物だけ・行の無い節も一覧に要る"""
        whole = {"id": "D-101", "what": "節", "state": "none", "reason": "画面が無い"}
        data = {**BASE, "items": [BASE["items"][0], whole]}
        self.assertEqual(self.errors(data), [])
        self.red("節ごと書けるのは", {**BASE, "items": [BASE["items"][0], {**whole, "state": "needed", "plan": "P-01"}]})
        self.put(gate.LOG, LOG + "<!-- decision: D-102\n     decided_at: 2026-12-30 -->\n")
        self.red("D-102：決定ログに在る節が、一覧に無い")

    def test_unknown_decision(self) -> None:
        """K2068-CI-005 一覧に無い決めを指す（決定ログ・チケット・突き合わせの表）"""
        for id_ in ("D-101.9", "D-999", "K-9999", "M-99", "なにか"):
            data = copy.deepcopy(BASE)
            data["items"].append({"id": id_, "what": "無い", "state": "none", "reason": "無い"})
            self.red(f"{id_}：一覧が指す決めが無い", data)

    def test_spec_missing(self) -> None:
        """K2068-CI-006 試験のファイル・その名の試験が木に無い（コメントにした物も無いと数える）"""
        self.red("試験のファイルが木に無い", self.changed(1, tests=[{"file": PHONE, "name": "x", "form": "pc"}]))
        self.red("その名の試験が無い", self.changed(1, tests=[{"file": SPEC, "name": "作る", "form": "pc"}]))
        self.red("CI が流す置き場", self.changed(1, tests=[{"file": "apps/e2e/a.spec.ts", "name": "x", "form": "pc"}]))
        self.put(SPEC, '  // test("作って残る", async () => {});\n/* \ntest("作って残る", f);\n*/\n')
        self.red("その名の試験が無い")

    def test_skipped(self) -> None:
        """K2068-CI-007 試験が skip / fixme（名前の所・囲み・中の条件）"""
        name = '"作って残る", async () => {'
        for src in (
            f"test.skip({name}}});",
            f"test.fixme({name}}});",
            f'test.describe.skip("囲み", () => {{ test({name}}}); }});',
            f"test({name} test.skip(true, '後で'); }});",
            f"test({name} test.info().fixme(); }});",
        ):
            with self.subTest(src):
                self.put(SPEC, src)
                self.red("試験を飛ばしている")
        self.put(SPEC, f'test({name}}});\ntest.skip("ほかの試験", f);\n')
        self.assertEqual(self.errors(), [], "同じファイルのほかの名の試験の skip は、この結びの赤にしない")

    def test_fake_api(self) -> None:
        """K2068-CI-008 口が作り物の試験は結べない"""
        for line in (
            'await page.route("**/api", f);',
            "matchMock(page);",
            'page.goto("/dev/mock/v2");',
            'import { m } from "./list-mock";',
        ):
            with self.subTest(line):
                self.put(SPEC, f'{line}\ntest("作って残る", async () => {{}});\n')
                self.red("口が作り物")

    def test_forms(self) -> None:
        """K2068-CI-009 PC・iPhone の形：書いた形で流す試験が要る・iPhone は WebKit の形で流す"""
        phone = {"file": PHONE, "name": "電話", "form": "iphone"}
        both = [*BASE["items"][1]["tests"], phone]
        self.put(PHONE, 'import { PHONE } from "../_lib/webkit-phone";\ntest("電話", async () => {});\n')
        self.assertEqual(self.errors(self.changed(1, forms=["pc", "iphone"], tests=both)), [])
        self.red("iphone の形で流す試験が無い", self.changed(1, forms=["pc", "iphone"]))
        self.red("forms は", self.changed(1, forms=[]))
        self.put(PHONE, 'test("電話", async () => {});\n')
        self.red("iPhone の形（webkit-phone）で流していない", self.changed(1, forms=["pc", "iphone"], tests=both))

    def test_fields(self) -> None:
        """K2068-CI-010 訳・並び・作り物の欄が空、同じ ID が 2 つ、どの決めも指さない並び"""
        self.red("訳（reason）が無い", self.changed(2, reason=" "))
        self.red("書く試験の並び（plans）に無い", self.changed(0, plan="P-99"))
        self.red("fakes", self.changed(1, fakes=None))
        self.red("結んだ試験が無い", self.changed(1, tests=[]))
        self.red("state は", self.changed(1, state="ok"))
        self.red("同じ ID が 2 つ", {**BASE, "items": [*BASE["items"], BASE["items"][2]]})
        self.red("どの決めも指していない並び", {**BASE, "plans": [*BASE["plans"], {**BASE["plans"][0], "id": "P-02"}]})
        self.red("並びの steps が空", {**BASE, "plans": [{**BASE["plans"][0], "steps": ""}]})

    def test_needed_is_red(self) -> None:
        """K2068-CI-012 試験の無い決めは赤（下絵の OK を待つ物だけは除く）"""
        self.assertEqual(self.errors(), [])
        with mock.patch.object(gate, "WAITING", frozenset()):
            self.red("D-100.2：決めた物に端から端の試験が無い")

    def test_unreadable(self) -> None:
        """K2068-CI-011 決定ログか一覧が読めない時は緑にしない"""
        self.put(gate.LIST, "{")
        self.assertIn("を読めない", gate.check(self.root)[0][0])
        self.put(gate.LOG, "決めの無い字\n")
        self.red("1 つも読めない")
        (self.root / gate.LOG).unlink()
        self.assertIn("ファイルが無い", gate.check(self.root)[0][0])


if __name__ == "__main__":
    unittest.main()
