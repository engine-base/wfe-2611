# K-2018 台帳の形（画面 /settings/ledgers・行為 A44・D-038・D-039・D-200.8）。口 6 本：
#   listLedgerDefs（見える台帳の全部と、書けるか・自分のAI・項目の種類・上限 を 1 回で読む）／createLedgerDef（台帳を足す）／
#   updateLedgerDef（今の形の全部を渡して保存する・版で同時の直しを止める）／askLedgerDefManager（形を変えられる人の鈴に頼む）／
#   listLedgerFills（足した項目を過去の分まで埋める頼みを読む）／reportLedgerFill（埋めた値を届ける）。
#   項目の種類・役の印・上限は表の行（ledger_field_types・ledger_field_roles・ledger_limits）で決まる。口の入力に種類の enum も上限の数も書かない
#   （下の値域は入口の守りの天井だけ）。見える・書けるは DB の関数の中で確かめる（行に結ぶ決まり perm.row は付けない：会社の根の台帳をグループの人も読むため）。
#   振る舞いの本体は apps/api/src/features/F9/ledger-def/ と 20261228100000_ledger_def_shape.sql
_SHAPE = ["ledger_stages", "ledger_fields", "ledger_views"]

SCREEN_API = {
    "ledger-def": [
        ("GET", "/ledger-defs", "A44", "ledger_definitions", "listLedgerDefs", _SHAPE + ["ledger_field_fills"]),
        ("POST", "/ledger-defs", "A44", "ledger_definitions", "createLedgerDef", _SHAPE + ["audit_events"]),
        ("PATCH", "/ledger-defs/:id", "A44", "ledger_definitions", "updateLedgerDef", _SHAPE + ["ledger_records", "ledger_field_fills", "audit_events"]),
        ("POST", "/ledger-defs/ask", "A44", "ledger_definitions", "askLedgerDefManager", ["notifications", "audit_events"]),
        ("GET", "/ledger-defs/fills", "A44", "ledger_definitions", "listLedgerFills", ["ledger_field_fills"]),
        ("POST", "/ledger-defs/fills/:id", "A44", "ledger_definitions", "reportLedgerFill", ["ledger_field_fills", "ledger_records", "audit_events"]),
    ],
}

PERMS = {
    "listLedgerDefs": ("read", "会社のメンバー（見える台帳だけが出る。見える・書けるは DB の関数が確かめる）", False),
    "createLedgerDef": ("write", "置く先の scope に ledger_definitions の edit を持つ人（DB の関数が確かめる。無ければ 403）", False),
    "updateLedgerDef": ("write", "その台帳の scope に ledger_definitions の edit を持つ人（DB の関数が確かめる。無ければ 403）", False),
    "askLedgerDefManager": ("read", "会社のメンバー（形を変えられない人が、変えられる人に頼む）", False),
    "listLedgerFills": ("read", "会社のメンバー（本人が頼んだ頼みだけが出る）", False),
    "reportLedgerFill": ("write", "その頼みを頼んだ本人だけ（ほかの人には 404）", False),
}

_VIEW = {"layouts": "array", "list_columns": "uuid[]", "summary": "array"}
INPUTS = {
    "createLedgerDef": ("LedgerDefCreateInput", {"name": "string", "scope_id": "uuid?", "stages": "array", "fields": "array", **_VIEW}),
    "updateLedgerDef": ("LedgerDefUpdateInput", {"version": "integer", "name": "string", "stages": "array", "fields": "array", **_VIEW}),
    "askLedgerDefManager": ("LedgerDefAskInput", {}),
    "reportLedgerFill": ("LedgerFillReportInput", {"values": "array", "done": "boolean"}),
}
REQUIRED_INPUTS = {
    "createLedgerDef": ["name"],
    "updateLedgerDef": ["version", "stages", "fields"],
    "reportLedgerFill": ["values"],
}
# 入口の守りの天井（上限そのものではない。上限は表 ledger_limits の行で、超えると 409 E-LDG-003）
_CEIL = {"stages": {"maxItems": 200}, "fields": {"maxItems": 200}, "summary": {"maxItems": 50}}
VALUE_RANGES = {
    "createLedgerDef": {"name": {"maxLength": 200}, **_CEIL},
    "updateLedgerDef": {"name": {"maxLength": 200}, **_CEIL},
    "reportLedgerFill": {"values": {"maxItems": 200}},
}

# 台帳の 1 つ（鍵ちょうど 12）。group が null＝会社の全部で使う台帳
_DEF = ("LedgerDef", {"id": "uuid", "name": "string", "version": "integer", "group": "object?", "count": "integer", "can_edit": "boolean",
                      "stages": "array", "fields": "array", "layouts": "array", "list_columns": "array", "summary": "array", "fills": "array"})
# 埋める頼み（鍵ちょうど 6）と、本人の頼みの一覧の 1 行（鍵ちょうど 8）
_FILL = {"id": "uuid", "ledger_id": "uuid", "field_id": "uuid", "status": "string", "total": "integer", "filled": "integer"}
RESPONSES = {
    "listLedgerDefs": _DEF,
    "createLedgerDef": _DEF,
    "updateLedgerDef": _DEF,
    "askLedgerDefManager": ("LedgerDefAsked", {"asked": "integer"}),
    "listLedgerFills": ("LedgerFillTask", {**_FILL, "ledger_name": "string", "field": "object"}),
    "reportLedgerFill": ("LedgerFill", dict(_FILL)),
}
# 画面と道具が使う値（鍵ちょうど 4）。ai が null＝本人に自分のAI が無い
META = {
    "listLedgerDefs": {"can_manage": "boolean", "ai": "object?", "field_types": "array", "limits": "object"},
}
LIST_DETAILS = {
    "listLedgerDefs": {"sort": False, "desc": "取得（ledger_definitions）— 見える台帳の形の全部（グループの並び → 名前 → 会社の全部は最後）", "meta": "{ can_manage, ai, field_types, limits }"},
    "listLedgerFills": {"sort": False, "desc": "取得（ledger_field_fills）— 本人が頼んだ、まだ済んでいない埋める頼み（作った順）"},
}

SUCCESS_STATUS = {"createLedgerDef": 201, "updateLedgerDef": 200, "askLedgerDefManager": 200, "reportLedgerFill": 200}

RATES = {
    "listLedgerDefs": "120/min/user",
    "createLedgerDef": "30/min/user",
    "updateLedgerDef": "30/min/user",
    "askLedgerDefManager": "10/min/user",
    "listLedgerFills": "120/min/user",
    "reportLedgerFill": "60/min/user",
}

_FORBIDDEN = {"status": 403, "code": "FORBIDDEN", "body": {"error": "forbidden", "code": "FORBIDDEN"}, "errors": [],
              "trigger": "台帳（置く先の scope）は見えるが ledger_definitions の edit が無い",
              "ears_form": "UNWANTED: IF 台帳の形を変える権限が無い人なら、Kaname は 403 を返し、台帳も証跡も変えない"}
_GONE = {"status": 404, "code": "E-PAGE-001", "body": {"error": "not_found", "code": "E-PAGE-001"}, "errors": ["E-PAGE-001"],
         "trigger": "台帳・scope・頼みが無い・見えない・別の会社の物・消した（欄も details も付けない＝在るかを漏らさない）",
         "ears_form": "UNWANTED: IF 指した物が無いか見えないなら、Kaname は 404 を返し、在るかを漏らさず何も変えない"}
_INVALID = {"status": 422, "code": "VALIDATION_ERROR", "body": {"error": "validation_failed", "details": []}, "errors": [],
            "trigger": "欄が無い・型が違う・名前が空か長すぎる・知らない色・知らない種類・選び肢や役の印が種類に合わない・この台帳に無い行の id・今ある項目の種類を変える・見え方や要約の形の誤り・知らない欄（strict）・:id が uuid でない",
            "ears_form": "UNWANTED: IF 入力の形が決まりに合わないなら、Kaname は 422 と欄ごとの理由を返し、台帳も証跡も変えない"}
_NAME = {"status": 409, "code": "E-LDG-001", "body": {"error": "conflict", "code": "E-LDG-001"}, "errors": ["E-LDG-001"],
         "trigger": "同じ scope に同じ名前（前後の空白を落として NFC にそろえた後）の消していない台帳が在る",
         "ears_form": "UNWANTED: IF 同じグループに同じ名前の台帳が在るなら、Kaname は 409 と E-LDG-001 を返し、台帳も証跡も変えない"}
_LIMIT = {"status": 409, "code": "E-LDG-003", "body": {"error": "conflict", "code": "E-LDG-003"}, "errors": ["E-LDG-003"],
          "trigger": "会社の台帳・段階・項目・選び肢・要約の数が、表 ledger_limits の上限を超える（details に何の上限かと今の値）",
          "ears_form": "UNWANTED: IF 表の上限を超えるなら、Kaname は 409 と E-LDG-003 を返し、台帳も証跡も変えない"}
_DOWN = {"status": 503, "code": "E-PAGE-003", "body": {"error": "dependency", "code": "E-PAGE-003"}, "errors": ["E-PAGE-003"],
         "trigger": "台帳の形を読み書きする DB の関数が使えない・書けない（1 つの取引なので何も残らない）",
         "ears_form": "UNWANTED: IF 台帳の形を読み書きできないなら、Kaname は 503 と E-PAGE-003 を返し、何も残さない"}
ERRORS_4XX = {
    "listLedgerDefs": [dict(_DOWN)],
    "createLedgerDef": [dict(_FORBIDDEN), dict(_GONE), dict(_NAME), dict(_LIMIT), dict(_INVALID), dict(_DOWN)],
    "updateLedgerDef": [
        dict(_FORBIDDEN), dict(_GONE), dict(_NAME),
        {"status": 409, "code": "E-LDG-002", "body": {"error": "conflict", "code": "E-LDG-002"}, "errors": ["E-LDG-002"],
         "trigger": "渡した version が今の version と違う（先にほかの人が保存した・同時に 2 本）",
         "ears_form": "UNWANTED: IF 渡した版が今の版と違うなら、Kaname は 409 と E-LDG-002 を返し、台帳も証跡も変えない"},
        dict(_LIMIT), dict(_INVALID), dict(_DOWN),
    ],
    "askLedgerDefManager": [
        {"status": 409, "code": "E-LDG-004", "body": {"error": "conflict", "code": "E-LDG-004"}, "errors": ["E-LDG-004"],
         "trigger": "台帳の形を変えられる今のメンバーが、本人のほかに 1 人も居ない",
         "ears_form": "UNWANTED: IF 頼める人が 1 人も居ないなら、Kaname は 409 と E-LDG-004 を返し、鈴にも証跡にも書かない"},
        {"status": 422, "code": "VALIDATION_ERROR", "body": {"error": "validation_failed", "details": []}, "errors": [],
         "trigger": "体に欄が在る（strict）",
         "ears_form": "UNWANTED: IF 体に知らない欄が在るなら、Kaname は 422 を返し、鈴にも証跡にも書かない"},
        dict(_DOWN),
    ],
    "listLedgerFills": [dict(_DOWN)],
    "reportLedgerFill": [
        dict(_GONE),
        {"status": 409, "code": "E-LDG-005", "body": {"error": "conflict", "code": "E-LDG-005"}, "errors": ["E-LDG-005"],
         "trigger": "もう済んだ（status が done の）頼みに届けた",
         "ears_form": "UNWANTED: IF 頼みがもう済んでいるなら、Kaname は 409 と E-LDG-005 を返し、値も頼みも変えない"},
        {"status": 422, "code": "VALIDATION_ERROR", "body": {"error": "validation_failed", "details": []}, "errors": [],
         "trigger": "values が無い・並びでない・200 個を超える・同じ 1 件が 2 つ・その台帳の 1 件でない・値が項目の種類に合わない・知らない欄（strict）・:id が uuid でない",
         "ears_form": "UNWANTED: IF 届けた値が決まりに合わないなら、Kaname は 422 と欄ごとの理由を返し、値も頼みも変えない"},
        dict(_DOWN),
    ],
}

# 列 ledger_definitions.name は前からの表で null を許すが、3 つの口は null を返さない（K144-SHAPE-013 の言い切り）
_NAME_NOT_NULL = "消していない台帳の名前は移行（20261228100000）で全部埋め、足す・保存は空の名前を 422 で断る"
NOT_NULL_ANSWERS = {
    "listLedgerDefs.name": _NAME_NOT_NULL,
    "createLedgerDef.name": _NAME_NOT_NULL,
    "updateLedgerDef.name": _NAME_NOT_NULL,
}
