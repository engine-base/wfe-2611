#!/usr/bin/env python3
"""K-2072 の形の試験：staging の統合テストの記録に、1 本の中のどこに何秒かかったかを出す（apps/e2e/staging/_lib/step-times.mjs）。行 ID は K2072-FM-NNN。
staging にはつながない。作りものの歩の記録を node で本物の台本に渡して、出る行を見る"""
from __future__ import annotations

import json
import pathlib
import re
import subprocess
import unittest

ROOT = pathlib.Path(__file__).resolve().parents[2]
LIB = ROOT / "apps" / "e2e" / "staging" / "_lib"
RUN = """
import('./apps/e2e/staging/_lib/step-times.mjs').then(async (m) => {
  let s = ''; for await (const c of process.stdin) s += c;
  const r = JSON.parse(s);
  const dated = (x) => ({ ...x, startTime: new Date(x.startTime), steps: (x.steps ?? []).map(dated) });
  process.stdout.write(JSON.stringify(m.stepLines(dated(r))));
})
"""
START = 1798769769210   # 2027-01-01 11:16:09.210（日本時間）
SECRET = "PLANTED-typed-value"


def step(at: int, ms: int, category: str, title: str, place: str | None = "/work/apps/e2e/staging/_lib/steps.ts:83", steps: list | None = None) -> dict:
    out: dict = {"startTime": START + at, "duration": ms, "category": category, "title": title, "steps": steps or []}
    if place:
        file, line = place.rsplit(":", 1)
        out["location"] = {"file": file, "line": int(line), "column": 3}
    return out


def lines(duration: int, steps: list[dict]) -> list[str]:
    out = subprocess.run(["node", "-e", RUN], cwd=ROOT, input=json.dumps({"startTime": START, "duration": duration, "steps": steps}),
                         capture_output=True, text=True, timeout=60)
    if out.returncode != 0:
        raise AssertionError(out.stderr[-600:])
    return json.loads(out.stdout)


class StepTimes(unittest.TestCase):
    def test_K2072_FM_001_parts(self) -> None:
        """開く・操作・確かめ・画面の外の待ちに分け、2 秒以上の所だけを起きた順に 1 行ずつ出す。入れ物の中の歩も数え、二重には数えない"""
        got = lines(12_000, [
            step(0, 300, "hook", "Before Hooks", None, [step(0, 300, "fixture", 'Fixture "page"', None, [step(100, 200, "pw:api", "Create page", None)])]),
            step(300, 4_100, "pw:api", 'Navigate to "/signup"'),
            step(4_400, 600, "pw:api", f'Fill "{SECRET}"'),
            step(5_000, 1_000, "expect", "確かめの文", "/work/apps/e2e/staging/_lib/auth-steps.ts:29",
                 [step(5_000, 900, "pw:api", "Query count")]),
            step(9_500, 2_000, "pw:api", "Reload", "/work/apps/e2e/staging/k922-guest.spec.ts:133"),
            step(11_500, 500, "hook", "After Hooks", None, [step(11_500, 500, "pw:api", "Close context", None)]),
        ])
        self.assertEqual(got, [
            "  内訳：開く 2 回 6.1 秒・操作 3 回 1.3 秒・確かめ 1 回 1.0 秒・画面の外 3.6 秒",
            "  11:16:09 から 4.1 秒 開く steps.ts:83",
            "  11:16:15 から 3.5 秒 画面の外 auth-steps.ts:29 の後",
            "  11:16:18 から 2.0 秒 開く k922-guest.spec.ts:133",
        ])

    def test_K2072_FM_002_side_by_side_and_cut(self) -> None:
        """並んで動く歩の陰を「画面の外」に数えない。時間切れで終わらなかった歩（長さ -1）は、試験の終わりまでとみなす"""
        got = lines(10_000, [
            step(0, 6_000, "pw:api", "Click"),
            step(1_000, 1_000, "expect", "確かめの文"),
            step(6_000, -1, "pw:api", "Click", "/work/apps/e2e/staging/_lib/steps.ts:90"),
        ])
        self.assertEqual(got, [
            "  内訳：開く 0 回 0.0 秒・操作 2 回 10.0 秒・確かめ 1 回 1.0 秒・画面の外 0.0 秒",
            "  11:16:09 から 6.0 秒 操作 steps.ts:83",
            "  11:16:15 から 4.0 秒 操作 steps.ts:90",
        ])
        self.assertEqual(lines(3_000, [step(0, 3_000, "hook", "Before Hooks", None, [step(0, 3_000, "fixture", 'Fixture "context"', None)])]), [
            "  内訳：開く 0 回 0.0 秒・操作 0 回 0.0 秒・確かめ 0 回 0.0 秒・準備・片付け 1 回 3.0 秒・画面の外 0.0 秒",
            "  11:16:09 から 3.0 秒 準備・片付け 場所の記録なし",
        ], "中の歩が無い道具の用意は「画面の外」に数えない")
        self.assertEqual(lines(0, []), [], "歩の記録が無い試験（飛ばした物）には何も出さない")

    def test_K2072_FM_003_no_titles_in_records(self) -> None:
        """歩の題（入れた字・住所・確かめの文が乗る）と、ファイルの置き場の道は、記録に出さない"""
        got = "\n".join(lines(9_000, [
            step(0, 3_000, "pw:api", f'Fill "{SECRET}" getByLabel("パスワード")'),
            step(3_000, 3_000, "pw:api", f'Navigate to "https://planted-host.example.test/verify-email?token={SECRET}"'),
            step(6_000, 3_000, "expect", f"確かめの文 {SECRET}"),
        ]))
        self.assertEqual(len(got.splitlines()), 4, "3 つとも 1 行ずつ出る")
        for gone in (SECRET, "planted-host", "token", "パスワード", "確かめの文", "/work/"):
            self.assertNotIn(gone, got, f"題か道が出ている：{gone}")

    def test_K2072_FM_004_reporter_prints_them(self) -> None:
        """報告は、どの試験の後にもこの内訳を出す（通った試験も。次の回と比べるため）"""
        text = (LIB / "scrub-reporter.ts").read_text(encoding="utf-8")
        body = text.split("onTestEnd(", 1)[1].split("onError(", 1)[0]
        self.assertRegex(body, r"for \(const line of stepLines\(result\)\) process\.stdout\.write\(`\$\{line\}\\n`\);")
        self.assertLess(body.index("stepLines(result)"), body.index("if (result.status"), "通った・落ちたの分かれ目より前")
        self.assertIsNone(re.search(r"\b(?:step|s)\.title\b", body), "報告は歩の題を書かない")


if __name__ == "__main__":
    unittest.main()
