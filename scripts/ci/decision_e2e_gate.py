#!/usr/bin/env python3
"""決めと端から端の試験を 1 対 1 で結ぶ検査（K-2068）。

正：01_hearing/決定ログ_進行中.md（2026-12-26 以降の決め）と 07_qa/decision-e2e.json（一覧）。
赤：決めが一覧に無い・一覧に無い決めを指す・結んだ試験が木に無い・飛ばしている（skip / fixme）・口が作り物・試験が無いまま（下絵の OK を待つ物だけは除く）。
使い方：python3 scripts/ci/decision_e2e_gate.py [--root <木>]（0=緑・1=赤）。CI では decision_e2e_gate_test.py が本物の木に当てる。
"""
from __future__ import annotations

import argparse
import json
import re
import sys
from pathlib import Path
from typing import Any

LOG = "01_hearing/決定ログ_進行中.md"
LIST = "07_qa/decision-e2e.json"
MATCH = "07_qa/decision-match.md"
SINCE = "2026-12-26"  # この日から後の決めを見る（一覧の側では変えられない）
STATES = {"linked", "needed", "none"}
FORMS = {"pc", "iphone"}
# 試験がまだ無くてよいのは、下絵の OK を待っていて本体に無い物だけ（K-2070）。作ったらここから消し、試験を結ぶ。足す時は本人の決めが要る
WAITING = frozenset({"M-06", "M-07", "M-08", "M-10"})
SPEC_DIR = "apps/web/tests/"  # CI の integration と extra-playwright が全部流す置き場

DATE = re.compile(r"(?<!\d)(20\d\d-\d\d-\d\d)(?!\d)")
HEAD = re.compile(r"<!-- decision: (D-\d+)\b")
DECIDED = re.compile(r"^\s*decided_at:\s*(20\d\d-\d\d-\d\d)")
ROW = re.compile(r"^\| (D-\d+)\.(\d+) \|")
FAKE = re.compile(r"\.route\(|\bmatchMock\b|/dev/mock|from \"[^\"]*-mock\"")
SKIP_CALL = re.compile(r"\.(?:skip|fixme)\(\s*(?![\"'`\s])|describe\.(?:skip|fixme)\(")


def decisions(text: str, since: str = SINCE) -> dict[str, set[str]]:
    """節 → その節で一覧に要る行の ID。節の日付か、行の中の日付が since 以降の物。"""
    out: dict[str, set[str]] = {}
    section, decided = "", ""
    for line in text.splitlines():
        if head := HEAD.search(line):
            section, decided = head[1], ""
        elif section and not decided and (day := DECIDED.match(line)):
            decided = day[1]
            if decided >= since:
                out.setdefault(section, set())
        elif row := ROW.match(line):
            newest = max(DATE.findall(line), default="")
            own = row[1] == section and decided >= since
            if own or newest >= since:
                out.setdefault(row[1], set()).add(f"{row[1]}.{row[2]}")
    return out


def all_rows(text: str) -> set[str]:
    return {f"{m[1]}.{m[2]}" for line in text.splitlines() if (m := ROW.match(line))}


def code_only(src: str) -> str:
    """行の頭から始まるコメントを落とす（消した試験を在ると数えないため）。"""
    src = re.sub(r"^[ \t]*/\*.*?\*/", "", src, flags=re.S | re.M)
    return re.sub(r"^[ \t]*//.*$", "", src, flags=re.M)


def spec_errors(root: Path, where: str, test: Any, forms: list[str]) -> list[str]:
    if not isinstance(test, dict) or not test.get("file") or not test.get("name"):
        return [f"{where}：試験は file と name の両方が要る"]
    file, name = str(test["file"]), str(test["name"])
    if not (file.startswith(SPEC_DIR) and file.endswith(".spec.ts")) or ".." in file:
        return [f"{where}：{file} は CI が流す置き場（{SPEC_DIR}**.spec.ts）に無い"]
    path = root / file
    if not path.is_file():
        return [f"{where}：試験のファイルが木に無い：{file}"]
    src = code_only(path.read_text(encoding="utf-8"))
    call = re.search(r"\btest((?:\.\w+)*)\(\s*([\"'`])" + re.escape(name) + r"\2", src)
    if not call:
        return [f"{where}：その名の試験が無い：{file} の「{name}」"]
    out = []
    if re.search(r"\.(skip|fixme)\b", call[1]) or SKIP_CALL.search(src):
        out.append(f"{where}：試験を飛ばしている（skip / fixme）：{file} の「{name}」")
    if FAKE.search(src):
        out.append(f"{where}：口が作り物の試験は端から端に数えない：{file}")
    if test.get("form") not in forms:
        out.append(f"{where}：試験の form は、項目の forms（{'・'.join(forms)}）のどれか")
    if test.get("form") == "iphone" and "webkit-phone" not in src:
        out.append(f"{where}：iPhone の形（webkit-phone）で流していない：{file}")
    return out


def item_errors(root: Path, item: dict[str, Any], plans: set[str]) -> list[str]:
    where = str(item.get("id"))
    state = item.get("state")
    if state not in STATES:
        return [f"{where}：state は {'・'.join(sorted(STATES))} のどれか"]
    out = [] if str(item.get("what", "")).strip() else [f"{where}：何ができる事か（what）が空"]
    if state == "none":
        if not str(item.get("reason", "")).strip():
            out.append(f"{where}：試験を置かない訳（reason）が無い")
        if item.get("tests"):
            out.append(f"{where}：試験を置かないのに tests が在る")
        return out
    if state == "needed":
        if where not in WAITING:
            out.append(f"{where}：決めた物に端から端の試験が無い（書いて linked にする）")
        if item.get("plan") not in plans:
            out.append(f"{where}：書く試験の並び（plans）に無い：{item.get('plan')}")
        if item.get("tests"):
            out.append(f"{where}：「要る」のに tests が在る（結べたら linked にする）")
        return out
    forms = item.get("forms")
    if not isinstance(forms, list) or not forms or not set(forms) <= FORMS:
        return [*out, f"{where}：forms は pc・iphone の並び"]
    if not isinstance(item.get("fakes"), list):
        out.append(f"{where}：作り物で代えている所（fakes）の並びが無い（無ければ空の並び）")
    tests = item.get("tests")
    if not isinstance(tests, list) or not tests:
        return [*out, f"{where}：結んだ試験が無い"]
    out += [e for t in tests for e in spec_errors(root, where, t, forms)]
    covered = {t.get("form") for t in tests if isinstance(t, dict)}
    out += [f"{where}：{f} の形で流す試験が無い" for f in forms if f not in covered]
    return out


def known(root: Path, id_: str, rows: set[str], sections: set[str]) -> bool:
    if re.fullmatch(r"D-\d+\.\d+", id_):
        return id_ in rows
    if re.fullmatch(r"D-\d+", id_):
        return id_ in sections
    if re.fullmatch(r"K-\d+", id_):
        return (root / "11_tickets" / f"{id_}.md").is_file()
    if re.fullmatch(r"M-\d+", id_):
        match = root / MATCH
        return match.is_file() and f"| {id_} |" in match.read_text(encoding="utf-8")
    return False


def check(root: Path) -> tuple[list[str], dict[str, int]]:
    log, listing = root / LOG, root / LIST
    missing = [f"ファイルが無い：{p}" for p, f in ((LOG, log), (LIST, listing)) if not f.is_file()]
    if missing:
        return missing, {}
    text = log.read_text(encoding="utf-8")
    try:
        data = json.loads(listing.read_text(encoding="utf-8"))
        items, plan_list = data["items"], data["plans"]
        ids = [str(i["id"]) for i in items]
        plan_ids = [str(p["id"]) for p in plan_list]
    except (json.JSONDecodeError, KeyError, TypeError) as e:
        return [f"{LIST} を読めない：{type(e).__name__} {e}"], {}
    need = decisions(text)
    if not need:
        return [f"{LOG} から {SINCE} 以降の決めを 1 つも読めない"], {}
    out = [f"同じ ID が 2 つ在る：{i}" for i in sorted({i for i in ids if ids.count(i) > 1})]
    out += [f"同じ並びが 2 つ在る：{i}" for i in sorted({i for i in plan_ids if plan_ids.count(i) > 1})]
    rows, sections = all_rows(text), set(HEAD.findall(text))
    unknown = [i for i in ids if not known(root, i, rows, sections)]
    out += [f"{i}：一覧が指す決めが無い（決定ログ・チケット・突き合わせの表のどれにも無い）" for i in unknown]
    state = {str(i["id"]): i.get("state") for i in items}
    for section, wanted in sorted(need.items(), key=lambda kv: int(kv[0][2:])):
        if section in state:  # 節ごと外せるのは、試験を置かない物だけ
            if state[section] != "none":
                out.append(f"{section}：節ごと書けるのは試験を置かない物（none）だけ。行ごとに書く")
            continue
        if not wanted:
            out.append(f"{section}：決定ログに在る節が、一覧に無い")
        order = sorted(wanted - set(ids), key=lambda x: int(x.split(".")[1]))
        out += [f"{r}：決定ログに在る決めが、一覧に無い" for r in order]
    out += [e for i in items for e in item_errors(root, i, set(plan_ids))]
    for p in plan_list:
        gaps = [k for k in ("title", "steps", "forms", "size") if not p.get(k)]
        out += [f"{p['id']}：並びの {k} が空" for k in gaps]
        if not any(i.get("plan") == p["id"] and i.get("state") == "needed" for i in items):
            out.append(f"{p['id']}：どの決めも指していない並び（書けたら並びから消す）")
    return out, {s: sum(1 for v in state.values() if v == s) for s in sorted(STATES)}


def main() -> int:
    ap = argparse.ArgumentParser(description="決めと端から端の試験を結ぶ検査")
    ap.add_argument("--root", type=Path, default=Path(__file__).resolve().parents[2])
    errors, counts = check(ap.parse_args().root)
    for e in errors:
        print(f"赤 {e}")
    if counts:
        print(f"結んだ {counts['linked']}・試験が要る {counts['needed']}・試験を置かない {counts['none']}")
    print("decision_e2e_gate：" + (f"赤 {len(errors)} 件" if errors else "緑"))
    return 1 if errors else 0


if __name__ == "__main__":
    sys.exit(main())
