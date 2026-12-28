# K-2019 台帳（画面 /records・行為 A24・A47）と台帳の 1 件（画面 /records/:id・行為 A18・A19）。口 16 本（D-038・D-039・D-076・D-200.11）：
#   listLedgerRecords／getLedgerRecord／createLedgerRecord／updateLedgerRecord／moveLedgerRecordStage（動かして配る）／deleteLedgerRecord／
#   importLedgerRecords／requestLedgerImportDraft・getLedgerImportDraft（自分のAI が読む下書き）／requestLedgerAdvice・resolveLedgerAdvice（止まっている件の案）／
#   linkLedgerRecordTicket・unlinkLedgerRecordTicket／setLedgerRecordShares（取引先のグループに渡す）／setLedgerStageDispatch（段階ごとの配るもの）／
#   submitLedgerAiResult（PC が答えを返す・auth device）。
#   見える・扱えるは DB の関数の中で確かめる（行に結ぶ決まり perm.row は付けない：会社の根の台帳をグループの人も読み、担当のメンバーは自分の件だけ・
#   取引先の人は渡された件だけを読むため。scripts/ci/row_rules.mjs の ROW_EXEMPT_FIELDS）。止まっていると数える日数・一覧と取り込みの上限は表 ledger_limits の行。
#   振る舞いの本体は apps/api/src/features/V2/records/ と packages/db/migrations/20261228201900〜201902
_REC = "ledger_records"
_AI = "ledger_ai_tasks"
_W = ["audit_events"]

SCREEN_API = {
    "records": [
        ("GET", "/records", "A24", _REC, "listLedgerRecords", ["ledger_definitions", "ledger_stages", "ledger_fields", _AI, "ledger_record_guest_shares"]),
        ("POST", "/records", "A47", _REC, "createLedgerRecord", ["ledger_definitions", "ledger_stages", "ledger_fields"] + _W),
        ("POST", "/records/import", "A47", _REC, "importLedgerRecords", ["ledger_definitions", "ledger_stages", "ledger_fields", _AI] + _W),
        ("POST", "/record-import-drafts", "A47", _AI, "requestLedgerImportDraft", ["ledger_definitions", "bridge_jobs"] + _W),
        ("GET", "/record-import-drafts/:id", "A47", _AI, "getLedgerImportDraft", []),
        ("POST", "/record-advice", "A24", _AI, "requestLedgerAdvice", ["ledger_definitions", _REC, "bridge_jobs"] + _W),
        ("POST", "/record-advice/:id/resolve", "A24", _AI, "resolveLedgerAdvice", [_REC, "tickets", "ledger_record_tickets"] + _W),
        ("POST", "/bridge/jobs/:id/ledger-result", "A47", "bridge_jobs", "submitLedgerAiResult", [_AI] + _W),
    ],
    "record-detail": [
        ("GET", "/records/:id", "A18", _REC, "getLedgerRecord", ["ledger_record_tickets", "ledger_record_guest_shares", _AI, "audit_events"]),
        ("PATCH", "/records/:id", "A18", _REC, "updateLedgerRecord", ["ledger_fields", _AI] + _W),
        ("POST", "/records/:id/stage", "A19", _REC, "moveLedgerRecordStage", ["ledger_stages", "tickets", "ledger_record_tickets", _AI] + _W),
        ("DELETE", "/records/:id", "A18", _REC, "deleteLedgerRecord", [_AI] + _W),
        ("POST", "/records/:id/tickets", "A18", _REC, "linkLedgerRecordTicket", ["ledger_record_tickets", "tickets"] + _W),
        ("DELETE", "/records/:id/tickets/:ticket_id", "A18", _REC, "unlinkLedgerRecordTicket", ["ledger_record_tickets"] + _W),
        ("PUT", "/records/:id/shares", "A18", _REC, "setLedgerRecordShares", ["ledger_record_guest_shares", "guest_groups", "ledger_fields"] + _W),
        ("PUT", "/record-stages/:id/dispatch", "A19", "ledger_stages", "setLedgerStageDispatch", ["members"] + _W),
    ],
}

_WIDE = "その台帳のグループを扱える人（管理者・そのグループのマネージャー・ledger_records の edit を持つ人。DB の関数が確かめる。無ければ 403・台帳が見えなければ 404）"
_OWN = "扱える人と、その 1 件の担当のメンバー（DB の関数が確かめる。担当でない件は 404）"
PERMS = {
    "listLedgerRecords": ("read", "会社のメンバー（扱える人は全部・メンバーは自分の担当の件・取引先の人は渡された件だけ。見える範囲は DB の関数が確かめる）", False),
    "getLedgerRecord": ("read", "その 1 件が見える人（見えなければ 404。取引先の人には渡された項目だけ・閲覧のみの形）", False),
    "createLedgerRecord": ("write", _WIDE, False),
    "updateLedgerRecord": ("write", _OWN, False),
    "moveLedgerRecordStage": ("write", _OWN, False),
    "deleteLedgerRecord": ("write", "その台帳のグループを扱える人だけ（担当のメンバーは 403・担当でない件は 404）", False),
    "importLedgerRecords": ("write", _WIDE, False),
    "requestLedgerImportDraft": ("write", _WIDE, False),
    "getLedgerImportDraft": ("read", "その下書きを頼んだ本人だけ（ほかの人には 404）", False),
    "requestLedgerAdvice": ("write", _WIDE, False),
    "resolveLedgerAdvice": ("write", _WIDE, False),
    "linkLedgerRecordTicket": ("write", _OWN, False),
    "unlinkLedgerRecordTicket": ("write", _OWN, False),
    "setLedgerRecordShares": ("write", _WIDE, False),
    "setLedgerStageDispatch": ("write", "その台帳の形を変えられる人（そのグループのマネージャー・管理者・ledger_definitions の edit。DB の関数が確かめる）", False),
    "submitLedgerAiResult": ("device", "PC の印だけ。自分の PC が取った台帳の仕事の結果だけ返せる", False),
}

INPUTS = {
    "createLedgerRecord": ("LedgerRecordCreateInput", {"ledger_id": "uuid", "title": "string", "stage_id": "uuid?", "owner_id": "uuid?", "amount": "integer?",
                                                       "occurred_on": "string?", "body": "string", "data": "object"}),
    "updateLedgerRecord": ("LedgerRecordUpdateInput", {"version": "integer", "title": "string", "owner_id": "uuid?", "amount": "integer?",
                                                       "occurred_on": "string?", "body": "string", "data": "object"}),
    "moveLedgerRecordStage": ("LedgerRecordMoveInput", {"version": "integer", "stage_id": "uuid", "occurred_on": "string?", "amount": "integer?", "dispatch_ids": "uuid[]"}),
    "importLedgerRecords": ("LedgerRecordImportInput", {"ledger_id": "uuid", "rows": "array", "draft_id": "uuid?"}),
    "requestLedgerImportDraft": ("LedgerImportDraftInput", {"ledger_id": "uuid", "file_name": "string", "columns": "array", "rows": "array"}),
    "requestLedgerAdvice": ("LedgerAdviceRequestInput", {"ledger_id": "uuid"}),
    "resolveLedgerAdvice": ("LedgerAdviceResolveInput", {"action": "string"}),
    "linkLedgerRecordTicket": ("LedgerRecordLinkInput", {"ticket_id": "uuid", "kind": "string"}),
    "setLedgerRecordShares": ("LedgerRecordSharesInput", {"shares": "array"}),
    "setLedgerStageDispatch": ("LedgerStageDispatchInput", {"items": "array"}),
    "submitLedgerAiResult": ("LedgerAiResultInput", {"result": "object?", "failed": "string?"}),
}
REQUIRED_INPUTS = {
    "createLedgerRecord": ["ledger_id", "title"],
    "updateLedgerRecord": ["version"],
    "moveLedgerRecordStage": ["version", "stage_id"],
    "importLedgerRecords": ["ledger_id", "rows"],
    "requestLedgerImportDraft": ["ledger_id", "file_name", "columns", "rows"],
    "requestLedgerAdvice": ["ledger_id"],
    "resolveLedgerAdvice": ["action"],
    "linkLedgerRecordTicket": ["ticket_id", "kind"],
    "setLedgerRecordShares": ["shares"],
    "setLedgerStageDispatch": ["items"],
}
INPUT_RULES = {
    "submitLedgerAiResult": {"oneOf": [{"required": ["result"]}, {"required": ["failed"]}]},
}
# 入力の守りの大きさ（運営が変える値ではない）。一覧と取り込みの行の数の上限は表 ledger_limits の行で、超えると口が 422（欄 rows）
_DATE = "^[0-9]{4}-[0-9]{2}-[0-9]{2}$"
_FIELDS = {"title": {"maxLength": 200}, "amount": {"minimum": 0, "maximum": 999999999999}, "occurred_on": {"pattern": _DATE}, "body": {"maxLength": 20000}}
_ROWS = {"minItems": 1, "maxItems": 100000}
VALUE_RANGES = {
    "createLedgerRecord": dict(_FIELDS),
    "updateLedgerRecord": {"version": {"minimum": 1}, **_FIELDS},
    "moveLedgerRecordStage": {"version": {"minimum": 1}, "amount": _FIELDS["amount"], "occurred_on": _FIELDS["occurred_on"], "dispatch_ids": {"maxItems": 200}},
    "importLedgerRecords": {"rows": dict(_ROWS)},
    "requestLedgerImportDraft": {"file_name": {"minLength": 1, "maxLength": 200}, "columns": {"minItems": 1, "maxItems": 50}, "rows": dict(_ROWS)},
    "resolveLedgerAdvice": {"action": {"enum": ["deal", "self"]}},
    "linkLedgerRecordTicket": {"kind": {"enum": ["child", "related"]}},
    "setLedgerRecordShares": {"shares": {"maxItems": 200}},
    "setLedgerStageDispatch": {"items": {"maxItems": 50}},
    "submitLedgerAiResult": {"failed": {"minLength": 1, "maxLength": 400}},
}
# 契約に書けない値の決まり（口の振る舞いのまま 422）。字は scripts/ci/contract_shape.d/K-2019.py と同じ
UNEXPRESSIBLE_422 = {
    "createLedgerRecord": [
        "title が前後の空白を落とすと空（E-REC-001）・制御文字が在る（E-REC-002）",
        "occurred_on が暦に無い日（欄 occurred_on）",
        "data の鍵がその台帳の項目の id でない・列に結ぶ項目（E-REC-003）・値が種類に合わない（E-REC-004）・JSON にして 16 KB を超える（欄 data）",
        "owner_id が同じ会社の消えていない人でない（E-REC-005）・stage_id がその台帳の消していない段階でない（E-REC-006）",
    ],
    "updateLedgerRecord": [
        "version のほかに変える欄が 1 つも無い（欄 version）・stage_id を渡す（欄 stage_id）",
        "title が前後の空白を落とすと空（E-REC-001）・制御文字が在る（E-REC-002）",
        "occurred_on が暦に無い日（欄 occurred_on）",
        "data の鍵がその台帳の項目の id でない・列に結ぶ項目（E-REC-003）・値が種類に合わない（E-REC-004）・JSON にして 16 KB を超える（欄 data）",
        "owner_id が同じ会社の消えていない人でない（E-REC-005）",
    ],
    "moveLedgerRecordStage": [
        "stage_id がその台帳の消していない段階でない（E-REC-006）",
        "dispatch_ids に動かす先の段階に無い配るものの id が在る（E-REC-051）",
        "occurred_on が暦に無い日（欄 occurred_on）",
    ],
    "importLedgerRecords": [
        "rows の数が表 ledger_limits の record_import_max を超える（欄 rows）",
        "rows の 1 行が { title, data? } の形でない・title が 201 字以上（欄 rows.<n>）",
        "rows の 1 行の title が空白だけ（E-REC-001・欄 rows.<n>.title）・制御文字が在る（E-REC-002）",
        "rows の 1 行の data の鍵・値が台帳の形に合わない（E-REC-003・E-REC-004・欄 rows.<n>.data.<鍵>）",
    ],
    "requestLedgerImportDraft": [
        "rows の数が表 ledger_limits の record_import_max を超える（欄 rows）",
        "columns・rows の値が字でない・1 つの値が 2001 字以上（欄 columns・rows）",
    ],
    "linkLedgerRecordTicket": ["ticket_id のチケットが無い・見えない・別の会社（E-REC-040）"],
    "setLedgerRecordShares": [
        "shares の 1 行が { guest_group_id, field_ids } の形でない・同じグループが 2 回（欄 shares.<n>）",
        "guest_group_id の取引先のグループが無い・消した・別の会社（E-REC-050）",
        "field_ids がその台帳の項目の id でない・列に結ぶ項目（E-REC-003）",
    ],
    "setLedgerStageDispatch": [
        "items の 1 行が { id?, title, note?, assignee_id } の形でない・title が空か 201 字以上・note が 501 字以上（欄 items.<n>）",
        "assignee_id が同じ会社の消えていない人か AI社員でない（E-REC-005）",
    ],
    "submitLedgerAiResult": [
        "result の形が仕事の種類の決まりに合わない（下書き：found・rows・ai_note／案：record_id・text・ask・title・assignee_id）（欄 result.<鍵>）",
    ],
}

# 一覧の 1 行（鍵ちょうど 16）と 1 件（鍵ちょうど 24）
_ROW = {"id": "uuid", "ledger_id": "uuid", "number": "string", "title": "string", "stage_id": "uuid?", "stage_entered_at": "string",
        "stuck_days": "integer?", "owner": "object?", "amount": "integer?", "occurred_on": "string?", "data": "object", "mine": "boolean",
        "can_edit": "boolean", "version": "integer", "created_at": "string", "updated_at": "string"}
_DETAIL = ("LedgerRecordDetail", {**_ROW, "body": "string", "can_delete": "boolean", "log": "array", "advice": "object?", "tickets": "array",
                                  "shares": "array?", "next": "object?", "read_only": "boolean"})
_DRAFT = ("LedgerImportDraft", {"id": "uuid", "ledger_id": "uuid", "state": "string", "file_name": "string", "line_count": "integer",
                                "found": "array", "rows": "array", "merged": "array", "ai_note": "string"})
RESPONSES = {
    "listLedgerRecords": ("LedgerRecordRow", dict(_ROW)),
    "getLedgerRecord": _DETAIL,
    "createLedgerRecord": _DETAIL,
    "updateLedgerRecord": _DETAIL,
    "moveLedgerRecordStage": _DETAIL,
    "deleteLedgerRecord": ("LedgerRecordDeleted", {"id": "uuid"}),
    "importLedgerRecords": ("LedgerRecordImported", {"ledger_id": "uuid", "stage_id": "uuid", "count": "integer", "ids": "array"}),
    "requestLedgerImportDraft": _DRAFT,
    "getLedgerImportDraft": _DRAFT,
    "requestLedgerAdvice": ("LedgerAdviceRequested", {"state": "string"}),
    "resolveLedgerAdvice": ("LedgerAdviceResolved", {"id": "uuid", "action": "string", "ticket": "object"}),
    "linkLedgerRecordTicket": _DETAIL,
    "unlinkLedgerRecordTicket": _DETAIL,
    "setLedgerRecordShares": _DETAIL,
    "setLedgerStageDispatch": ("LedgerStageDispatch", {"stage_id": "uuid", "items": "array"}),
    "submitLedgerAiResult": ("LedgerAiResult", {"state": "string"}),
}
META = {
    "listLedgerRecords": {"count": "integer", "limit": "integer", "truncated": "boolean", "amount_total": "integer", "can_add": "boolean", "wide": "boolean",
                          "shared": "boolean", "stuck_after_days": "integer", "import_max": "integer", "summary": "array", "advice": "object?",
                          "advice_state": "string", "ledger_counts": "object"},
    "moveLedgerRecordStage": {"dispatched": "array"},
}
QUERIES = {
    "listLedgerRecords": ["ledger_id"],
}
NO_EMPTY_QUERIES = {"listLedgerRecords": ["ledger_id"]}
LIST_DETAILS = {
    "listLedgerRecords": {"sort": False, "desc": "取得（ledger_records）— その台帳の見える件（新しい順 → 番号の小さい順。件数の上限は表 ledger_limits の行）",
                          "meta": "{ count, limit, truncated, amount_total, can_add, wide, shared, stuck_after_days, import_max, summary, advice, advice_state, ledger_counts }"},
}

SUCCESS_STATUS = {
    "createLedgerRecord": 201, "updateLedgerRecord": 200, "moveLedgerRecordStage": 200, "deleteLedgerRecord": 200, "importLedgerRecords": 201,
    "requestLedgerImportDraft": 201, "requestLedgerAdvice": 201, "resolveLedgerAdvice": 200, "linkLedgerRecordTicket": 201,
    "unlinkLedgerRecordTicket": 200, "setLedgerRecordShares": 200, "setLedgerStageDispatch": 200, "submitLedgerAiResult": 200,
}

RATES = {
    "listLedgerRecords": "120/min/user", "getLedgerRecord": "120/min/user", "createLedgerRecord": "60/min/user", "updateLedgerRecord": "60/min/user",
    "moveLedgerRecordStage": "60/min/user", "deleteLedgerRecord": "60/min/user", "importLedgerRecords": "10/min/user",
    "requestLedgerImportDraft": "10/min/user", "getLedgerImportDraft": "120/min/user", "requestLedgerAdvice": "10/min/user",
    "resolveLedgerAdvice": "60/min/user", "linkLedgerRecordTicket": "60/min/user", "unlinkLedgerRecordTicket": "60/min/user",
    "setLedgerRecordShares": "60/min/user", "setLedgerStageDispatch": "60/min/user", "submitLedgerAiResult": "60/min/device",
}


def _c(code, trigger, form):   # 409 の断り
    return {"status": 409, "code": code, "body": {"error": "conflict", "code": code}, "errors": [code], "trigger": trigger, "ears_form": form}


def _v(codes, trigger, form):   # 422 の断り（番号つきの物は errors に並べる）
    return {"status": 422, "code": "VALIDATION_ERROR", "body": {"error": "validation_failed", "details": []}, "errors": list(codes),
            "trigger": trigger, "ears_form": form}


_FORBIDDEN = {"status": 403, "code": "FORBIDDEN", "body": {"error": "forbidden", "code": "FORBIDDEN"}, "errors": [],
              "trigger": "台帳は見えるが、その操作ができない（メンバー・閲覧のみ・依頼する人）",
              "ears_form": "UNWANTED: IF 台帳は見えるがその操作ができない人なら、Kaname は 403 を返し、何も変えない"}
_GONE = {"status": 404, "code": "NOT_FOUND", "body": {"error": "not_found", "code": "NOT_FOUND"}, "errors": [],
         "trigger": "台帳・1 件・下書き・案・段階が無い・見えない・別の会社の物・消した（欄も details も付けない＝在るかを漏らさない）",
         "ears_form": "UNWANTED: IF 指した物が無いか見えないなら、Kaname は 404 を返し、在るかを漏らさず何も変えない"}
_DOWN = {"status": 503, "code": "E-PAGE-003", "body": {"error": "dependency", "code": "E-PAGE-003"}, "errors": ["E-PAGE-003"],
         "trigger": "台帳の 1 件を読み書きする DB の関数が使えない・書けない（1 つの取引なので何も残らない）",
         "ears_form": "UNWANTED: IF 台帳の 1 件を読み書きできないなら、Kaname は 503 と E-PAGE-003 を返し、何も残さない"}
_STALE = _c("E-REC-020", "渡した version が今の version と違う（先にほかの人が変えた・同時に 2 本）",
            "UNWANTED: IF 渡した版が今の版と違うなら、Kaname は 409 と E-REC-020 を返し、1 件も証跡も変えない")
_NOSTAGE = _c("E-REC-022", "その台帳に消していない段階が 1 つも無い",
              "UNWANTED: IF 台帳に段階が 1 つも無いなら、Kaname は 409 と E-REC-022 を返し、何も入れない")
_NOPC = _c("E-REC-030", "頼んだ人の PC がつながっていない",
           "UNWANTED: IF 頼んだ人の PC がつながっていないなら、Kaname は 409 と E-REC-030 を返し、仕事を積まない")
_BUSY = _c("E-REC-031", "同じ台帳の同じ種類の仕事が作っている途中（10 分以内）・未決の案が在る",
           "UNWANTED: IF 同じ台帳の仕事が作っている途中なら、Kaname は 409 と E-REC-031 を返し、仕事を積まない")
_T = "名前が無い・201 字以上・空白だけ（E-REC-001）・制御文字（E-REC-002）／金額が負・小数・上限超え／日付の形／本文 20001 字以上／data の鍵（E-REC-003）・値（E-REC-004）・16 KB 超え／担当にできない人（E-REC-005）／知らない欄（strict）"
_FORM = "UNWANTED: IF 入力の形が決まりに合わないなら、Kaname は 422 と欄ごとの理由を返し、何も変えない"
_REC_CODES = ["E-REC-001", "E-REC-002", "E-REC-003", "E-REC-004", "E-REC-005"]
ERRORS_4XX = {
    "listLedgerRecords": [dict(_GONE), _v([], "ledger_id が無い・uuid でない・知らない名前の問い合わせ", _FORM), dict(_DOWN)],
    "getLedgerRecord": [dict(_GONE), _v([], ":id が uuid でない", _FORM), dict(_DOWN)],
    "createLedgerRecord": [dict(_FORBIDDEN), dict(_GONE), dict(_NOSTAGE),
                           _v(_REC_CODES + ["E-REC-006"], _T + "／その台帳に無い段階（E-REC-006）／ledger_id が uuid でない", _FORM), dict(_DOWN)],
    "updateLedgerRecord": [dict(_GONE), dict(_STALE),
                           _v(_REC_CODES, _T + "／version が無い・変える欄が無い・stage_id を渡す／:id が uuid でない", _FORM), dict(_DOWN)],
    "moveLedgerRecordStage": [
        dict(_GONE), dict(_STALE),
        _c("E-REC-021", "動かす先が今の段階", "UNWANTED: IF 動かす先が今の段階なら、Kaname は 409 と E-REC-021 を返し、1 件も証跡も変えない"),
        _v(["E-REC-006", "E-REC-051"], "version・stage_id が無い／その台帳に無い段階（E-REC-006）／動かす先の段階に無い配るものの id（E-REC-051）／金額・日付の形／知らない欄（strict）／:id が uuid でない", _FORM),
        dict(_DOWN)],
    "deleteLedgerRecord": [dict(_FORBIDDEN), dict(_GONE), _v([], ":id が uuid でない", _FORM), dict(_DOWN)],
    "importLedgerRecords": [
        dict(_FORBIDDEN), dict(_GONE), dict(_NOSTAGE),
        _c("E-REC-032", "draft_id の下書きが ready でない・別の台帳・別の人の物・もう入れた",
           "UNWANTED: IF 渡した下書きが使えないなら、Kaname は 409 と E-REC-032 を返し、1 行も入れない"),
        _v(["E-REC-001", "E-REC-002", "E-REC-003", "E-REC-004"], "rows が無い・空・並びでない・上限の行を超える／1 行の名前が空白だけ（E-REC-001・欄 rows.<n>.title）・制御文字（E-REC-002）／台帳に無い項目（E-REC-003）・値（E-REC-004）／知らない欄（strict）", _FORM),
        dict(_DOWN)],
    "requestLedgerImportDraft": [
        dict(_FORBIDDEN), dict(_GONE), dict(_NOSTAGE), dict(_NOPC), dict(_BUSY),
        _v([], "columns が無い・0 個・51 個以上／rows が空・上限の行を超える・並びでない／file_name が空・201 字以上／1 つの値が 2001 字以上／知らない欄（strict）", _FORM),
        dict(_DOWN)],
    "getLedgerImportDraft": [dict(_GONE), _v([], ":id が uuid でない", _FORM), dict(_DOWN)],
    "requestLedgerAdvice": [
        dict(_FORBIDDEN), dict(_GONE), dict(_NOPC), dict(_BUSY),
        _c("E-REC-033", "その台帳に止まっている件が 1 件も無い", "UNWANTED: IF 止まっている件が無いなら、Kaname は 409 と E-REC-033 を返し、仕事を積まない"),
        _v([], "ledger_id が無い・uuid でない・知らない欄（strict）", _FORM), dict(_DOWN)],
    "resolveLedgerAdvice": [
        dict(_FORBIDDEN), dict(_GONE),
        _c("E-REC-034", "片付けた案・古くなった案をもう一度片付ける（同時の 2 本目も）", "UNWANTED: IF 案がもう無いなら、Kaname は 409 と E-REC-034 を返し、チケットを作らない"),
        _v([], "action が deal・self でない・知らない欄（strict）・:id が uuid でない", _FORM), dict(_DOWN)],
    "linkLedgerRecordTicket": [
        dict(_GONE),
        _c("E-REC-041", "同じチケットが同じ 1 件にもう付いている", "UNWANTED: IF そのチケットがもう付いているなら、Kaname は 409 と E-REC-041 を返し、行を増やさない"),
        _v(["E-REC-040"], "チケットが無い・見えない・別の会社（E-REC-040・欄 ticket_id）／kind が child・related でない／ticket_id・:id が uuid でない／知らない欄（strict）", _FORM),
        dict(_DOWN)],
    "unlinkLedgerRecordTicket": [dict(_GONE), _v([], ":id・:ticket_id が uuid でない", _FORM), dict(_DOWN)],
    "setLedgerRecordShares": [
        dict(_FORBIDDEN), dict(_GONE),
        _v(["E-REC-050", "E-REC-003"], "取引先のグループが無い・消した・別の会社（E-REC-050・欄 shares.<n>.guest_group_id）／その台帳に無い項目・列に結ぶ項目（E-REC-003・欄 shares.<n>.field_ids）／同じグループが 2 回／知らない欄（strict）／:id が uuid でない", _FORM),
        dict(_DOWN)],
    "setLedgerStageDispatch": [
        dict(_FORBIDDEN), dict(_GONE),
        _v(["E-REC-005"], "title が空・201 字以上／担当が分身・別の会社の人・消えた人（E-REC-005・欄 items.<n>.assignee_id）／知らない欄（strict）／:id が uuid でない", _FORM),
        dict(_DOWN)],
    "submitLedgerAiResult": [
        {"status": 401, "code": "UNAUTHENTICATED", "body": {"error": "unauthenticated", "code": "UNAUTHENTICATED"},
         "trigger": "PC の印が無い・形の違う印・失効した PC の印・人のセッション",
         "ears_form": "UNWANTED: IF PC の印が無いか失効しているなら、Kaname は 401 を返し、何も書かない"},
        {**_GONE, "trigger": "仕事が無い・この PC が受け取った物でない・台帳の仕事でない・動いていない（待っている・もう終わった）（在るかを漏らさない）",
         "ears_form": "UNWANTED: IF この PC が受け取った動いている台帳の仕事でないなら、Kaname は 404 を返し、何も書かない"},
        _v([], "result と failed の両方・どちらも無い／result の形・長さが仕事の種類の決まりに合わない／知らない欄／failed が空か 401 字以上",
           "UNWANTED: IF 返した答えが決まりに合わないなら、Kaname は 422 と欄ごとの理由を返し、仕事も下書きも案も変えない"),
        dict(_DOWN)],
}

# 答えの鍵 data は包み（1 件・一覧そのもの）で、列 ledger_records.data（項目の値）ではない。口は必ず物か並びを返す
_DATA_WRAP = "答えの data は包みの鍵（1 件か一覧そのもの）で、列 data ではない。関数は必ず物か並びを返し null を返さない"
NOT_NULL_ANSWERS = {f"{op}.data": _DATA_WRAP for op in (
    "listLedgerRecords", "getLedgerRecord", "createLedgerRecord", "updateLedgerRecord", "moveLedgerRecordStage",
    "linkLedgerRecordTicket", "unlinkLedgerRecordTicket", "setLedgerRecordShares")}
NOT_NULL_ANSWERS["importLedgerRecords.stage_id"] = "取り込んだ先の段階。台帳に段階が 1 つも無ければ 409 E-REC-022 で断るので、答えには必ず在る"
