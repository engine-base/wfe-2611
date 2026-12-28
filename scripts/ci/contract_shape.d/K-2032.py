# K-2032 配るものの口 6 本の契約の形の表に足す分（K-325 の断片）。入力と答えの形は screen_api.d/K-2032.py のまま
REQUIRED_INPUTS = {
    "createOpsCatalogItem": {"kind", "name", "content", "plan_ids"},   # screen_api.d/K-2032.py の REQUIRED_INPUTS と同じ
    "updateOpsCatalogItem": {"rev"},
    "releaseOpsCatalogItem": {"rev"},
    "switchOpsCatalogItem": {"rev", "on"},
    "saveOpsCatalogTags": {"tags"},
}
NO_REQUIRED_INPUTS = {}
PATH_PATTERNS = {}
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
AGENT_ANSWERS = {}
