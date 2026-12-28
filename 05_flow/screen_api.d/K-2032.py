# K-2032 運営：配るもの（画面 /ops/skills・行為 A59・D-200.15）。スキル・フック・テンプレを 1 つの口の組で扱う。運営の口 6 本：
#   getOpsCatalog（3 つの並び・タグ・プラン・会社を 1 回で読む）／createOpsCatalogItem（下書きを作る）／updateOpsCatalogItem（次の版の下書きに直す・タグはその場で替わる）／
#   releaseOpsCatalogItem（下書きを次の版にして配る・フックはかける）／switchOpsCatalogItem（止める・フックだけは効かせるも）／saveOpsCatalogTags（タグのマスターを並びごと保存する）。
#   書いた口は、どれも一覧の全部を返す（画面は読み直さない）。種類ごとの中身 content の形は apps/api/src/features/F12/ops-catalog/content.ts が確かめる。
#   数・種類・プランの上限はコードに書かない。振る舞いの本体は 20261228203200_ops_catalog.sql
_DEAL = ["distribution_versions", "tenant_distributions", "plans"]
SCREEN_API = {
    "ops-skills": [
        ("GET", "/ops/catalog", "A59", "distributions", "getOpsCatalog", _DEAL),
        ("POST", "/ops/catalog", "A59", "distributions", "createOpsCatalogItem", _DEAL + ["ops_audit_events"]),
        ("PATCH", "/ops/catalog/:id", "A59", "distributions", "updateOpsCatalogItem", _DEAL + ["ops_audit_events"]),
        ("POST", "/ops/catalog/:id/release", "A59", "distributions", "releaseOpsCatalogItem", _DEAL + ["ops_audit_events"]),
        ("PUT", "/ops/catalog/:id/state", "A59", "distributions", "switchOpsCatalogItem", _DEAL + ["ops_audit_events"]),
        ("PUT", "/ops/catalog-tags", "A59", "distributions", "saveOpsCatalogTags", _DEAL + ["ops_audit_events"]),
    ],
}

PERMS = {
    "getOpsCatalog": ("ops:distribute", "配るものを持つ運営の人", False),
    "createOpsCatalogItem": ("ops:distribute", "同上。下書きを作るだけで、どの会社にも効かない", False),
    "updateOpsCatalogItem": ("ops:distribute", "同上。次の版の下書きに入るだけで、どの会社にも効かない", False),
    "releaseOpsCatalogItem": ("ops:distribute", "同上。会社に効くので本人確認の取り直しが要る", True),
    "switchOpsCatalogItem": ("ops:distribute", "同上。会社に効くので本人確認の取り直しが要る", True),
    "saveOpsCatalogTags": ("ops:distribute", "同上。タグは運営が一覧を分ける物で、会社には出ない", False),
}

INPUTS = {
    "createOpsCatalogItem": ("OpsCatalogCreateInput", {"kind": "string", "name": "string", "content": "object", "plan_ids": "uuid[]",
                                                       "tag_ids": "uuid[]", "note": "string"}),
    "updateOpsCatalogItem": ("OpsCatalogUpdateInput", {"rev": "integer", "name": "string", "content": "object", "plan_ids": "uuid[]",
                                                       "tag_ids": "uuid[]", "note": "string"}),
    "releaseOpsCatalogItem": ("OpsCatalogReleaseInput", {"rev": "integer"}),
    "switchOpsCatalogItem": ("OpsCatalogSwitchInput", {"rev": "integer", "on": "boolean"}),
    "saveOpsCatalogTags": ("OpsCatalogTagsInput", {"tags": "array"}),
}
REQUIRED_INPUTS = {
    "createOpsCatalogItem": ["kind", "name", "content", "plan_ids"],
    "updateOpsCatalogItem": ["rev"],
    "releaseOpsCatalogItem": ["rev"],
    "switchOpsCatalogItem": ["rev", "on"],
    "saveOpsCatalogTags": ["tags"],
}
_REV = {"rev": {"minimum": 0}}
_TEXT = {"name": {"minLength": 1, "maxLength": 100}, "note": {"maxLength": 500}}
VALUE_RANGES = {
    "createOpsCatalogItem": {"kind": {"enum": ["skill", "hook", "template"]}, **_TEXT},
    "updateOpsCatalogItem": {**_REV, **_TEXT},
    "releaseOpsCatalogItem": dict(_REV),
    "switchOpsCatalogItem": dict(_REV),
}
UNEXPRESSIBLE_422 = {
    "createOpsCatalogItem": [
        "content が、その種類の形に合わない（欄 content.… の名前つき）",
        "plan_ids に運営のプランに無い id・tag_ids にマスターに無い id・content が指すテンプレ・スキル・会社が無い",
    ],
    "updateOpsCatalogItem": [
        "rev のほかに変える欄が 1 つも無い・content がどの種類の形にも合わない",
        "plan_ids に運営のプランに無い id・tag_ids にマスターに無い id・content が指すテンプレ・スキル・会社が無い",
    ],
    "saveOpsCatalogTags": [
        "名前が空・20 字より長い・同じ名前が 2 つ在る・選べる色でない・知らない id・印の付いたタグ（目標）が抜けている",
    ],
}

SUCCESS_STATUS = {"createOpsCatalogItem": 201, "updateOpsCatalogItem": 200, "releaseOpsCatalogItem": 200,
                  "switchOpsCatalogItem": 200, "saveOpsCatalogTags": 200}

# 6 本とも同じ形。items の 1 行：{ id, kind, name, state（draft・live・stopped）, version, plan_ids, tag_ids, using, rev, stopped_at, created_at,
#   draft（{ name, plan_ids, content, note, at } か null）, versions（[{ version, at, note, content }]・新しい順） }。
#   tags は並びの順：{ id, mark（目標は goal・ほかは null）, name, color_key }。plans は値段の順：{ id, name }。workspaces：{ id, name, plan_id }。
#   changed_id は書いた口が作った・直した物の id（読む口は null）
_CATALOG = ("OpsCatalog", {"items": "array", "tags": "array", "plans": "array", "workspaces": "array", "changed_id": "uuid?"})
RESPONSES = {op: _CATALOG for op in ("getOpsCatalog", *INPUTS)}

RATES = {"getOpsCatalog": "60/min/user", "createOpsCatalogItem": "60/min/user", "updateOpsCatalogItem": "120/min/user",
         "releaseOpsCatalogItem": "60/min/user", "switchOpsCatalogItem": "60/min/user", "saveOpsCatalogTags": "60/min/user"}


def _conflict(code, trigger, ears):
    return {"status": 409, "code": code, "body": {"error": "conflict", "code": code}, "errors": [code], "trigger": trigger, "ears_form": ears}


_GONE = {"status": 404, "code": "NOT_FOUND", "body": {"error": "not_found", "code": "NOT_FOUND"}, "errors": [],
         "trigger": "指した物が、運営のスキル・フック・テンプレでない（無い・消した・ひな形）",
         "ears_form": "UNWANTED: IF 指した配るものが無いなら、Kaname は 404 を返し、何も変えない"}
_NAME = _conflict("E-CAT-001", "同じ種類に同じ名前の物が在る（まだ出していない直しの名前も見る）",
                  "UNWANTED: IF 同じ種類に同じ名前の物が在るなら、Kaname は 409 と E-CAT-001 を返し、何も変えない")
_REV_OLD = _conflict("E-CAT-002", "送った rev が今の rev と違う＝開いている間に、ほかの運営の人が変えた",
                     "UNWANTED: IF 送られた rev が今の rev と違うなら、Kaname は 409 と E-CAT-002 を返し、何も変えない")
ERRORS_4XX = {
    "createOpsCatalogItem": [dict(_NAME)],
    "updateOpsCatalogItem": [dict(_GONE), dict(_NAME), dict(_REV_OLD)],
    "releaseOpsCatalogItem": [
        dict(_GONE), dict(_REV_OLD),
        _conflict("E-CAT-004", "版にする中身が足りない（SKILL.md の name・description、配るプラン、フックの文・時間・かける先）",
                  "UNWANTED: IF 版にする中身が足りないなら、Kaname は 409 と E-CAT-004 を返し、版も配りも足さない"),
    ],
    "switchOpsCatalogItem": [
        dict(_GONE), dict(_REV_OLD),
        _conflict("E-CAT-003", "止めようとしたテンプレを、配っているスキルか、まだ出していない直しが使っている",
                  "UNWANTED: IF スキルが使っているテンプレを止めようとしたなら、Kaname は 409 と E-CAT-003 を返し、何も変えない"),
        _conflict("E-CAT-005", "まだ 1 度も配っていない下書き、または、スキル・テンプレを on にしようとした（もう一度配るのは版を出す口）",
                  "UNWANTED: IF 下書きを入り切りしようとしたなら、Kaname は 409 と E-CAT-005 を返し、何も変えない"),
    ],
}

# distributions.name は null を許す列だが、items の中の値なので口の表には出ない
