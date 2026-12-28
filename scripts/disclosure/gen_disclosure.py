#!/usr/bin/env python3
"""開示資料の中身を設計から作る（K-2026・D-085・D-200.5）。

  python3 scripts/disclosure/gen_disclosure.py          … content.generated.json を書く
  python3 scripts/disclosure/gen_disclosure.py --check  … 書かずに、今のファイルの sections が作り直した結果と同じかを見る（違えば 1）

読む物：05_flow/flow.json の blueprint（行為も画面も deferred に無い物）と 03_architecture/dependency-boundaries.json の boundaries。
generated_at は sections が前のファイルと違う時だけ今の時刻に替える（同じなら前の値のまま＝何度流しても同じファイル）。
"""
import datetime
import json
import os
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
FLOW = os.path.join(ROOT, "05_flow", "flow.json")
DEPS = os.path.join(ROOT, "03_architecture", "dependency-boundaries.json")
OUT = os.path.join(ROOT, "apps", "api", "src", "features", "F12", "ops-disclosure", "content.generated.json")


def load(path):
    with open(path, encoding="utf-8") as f:
        return json.load(f)


def operations(flow):
    deferred = flow.get("deferred", {})
    items = []
    for act in flow["blueprint"].values():
        if act["id"] in deferred or act.get("screen") in deferred:
            continue
        gates = act.get("choke_points") or []
        label = f"{act['human']}（関門 {'・'.join(gates)}）" if gates else act["human"]
        items.append({"key": act["id"], "label": label})
    return {"key": "operations", "title": "できる操作", "items": items}


def boundaries(deps):
    items = [{"key": b["id"], "label": f"{b['concern']}：{b['vendor']}"} for b in deps["boundaries"]]
    return {"key": "boundaries", "title": "送るもの・送らないもの", "items": items}


def build():
    return [operations(load(FLOW)), boundaries(load(DEPS))]


def previous():
    if not os.path.exists(OUT):
        return None
    try:
        return load(OUT)
    except (OSError, ValueError) as e:
        print(f"gen_disclosure：今のファイルを読めない（{e}）。作り直す", file=sys.stderr)
        return None


def main(argv):
    sections = build()
    prev = previous()
    same = prev is not None and prev.get("sections") == sections and isinstance(prev.get("generated_at"), str)
    if "--check" in argv:
        if same:
            print("gen_disclosure：緑（content.generated.json は今の設計と同じ）")
            return 0
        print("gen_disclosure：赤 — content.generated.json が今の設計と違う。python3 scripts/disclosure/gen_disclosure.py を流す")
        return 1
    if same:
        print("gen_disclosure：変わりなし")
        return 0
    now = datetime.datetime.now(datetime.timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")
    with open(OUT, "w", encoding="utf-8") as f:
        f.write(json.dumps({"generated_at": now, "sections": sections}, ensure_ascii=False, indent=1) + "\n")
    print(f"gen_disclosure：書いた（できる操作 {len(sections[0]['items'])}・送るもの {len(sections[1]['items'])}）")
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
