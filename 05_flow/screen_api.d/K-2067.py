# K-2067 チケットを CSV で取り込む 3 つの口（D-128.83・D-128.85・D-128.119・D-219・行為 A99）。道と権限は本体 screen_api.py の行のまま
#   createTicketImport：画面が CSV を行と列に分け、列を合わせた後の字の並び rows を送る（ファイルは送らない・置かない）。
#     rows の 1 行 ＝ { line（ファイルの中の行の番号）, title, kind, assignee, due_on, start_on, stage, priority, priority_reason, estimate_hours, milestone, body, key, parent_key }（どれも字・無い欄は省ける）
#     defaults ＝ { kind_id?, assignee_member_id?, due_on? }（空の時に入れる値）・on_unknown ＝ skip（使えない値の行は入れない）｜default（決めた値で入れる）
#   3 つの口の答えは同じ形。rows の 1 行 ＝ { line, title, ok, reason（入らない訳）, notes（替えた値の一覧）, kind, assignee, due_on, stage, priority, id, number }（id と number は確定で作った時だけ）
#   数の上限は表 ledger_limits の行 ticket_import_max（契約に数を書かない）。振る舞いの本体は apps/api/src/features/F4/ticket-import/ と 20261230130000_ticket_csv_import.sql
INPUTS = {
    "createTicketImport": ("TicketImportInput", {"scope_id": "uuid", "file_name": "string", "source": "string", "mapping": "object",
                                                 "defaults": "object", "on_unknown": "string", "rows": "array"}),
    "commitTicketImport": ("TicketImportCommitInput", {}),
}
REQUIRED_INPUTS = {
    "createTicketImport": ["scope_id", "file_name", "source", "on_unknown", "rows"],
}
# rows の maxItems は入口の守りの天井（上限そのものではない。上限は表の行）
VALUE_RANGES = {
    "createTicketImport": {"file_name": {"minLength": 1, "maxLength": 255}, "source": {"enum": ["backlog", "generic"]},
                           "on_unknown": {"enum": ["skip", "default"]}, "rows": {"minItems": 1, "maxItems": 100000}},
}
# 契約に書けない値の決まり（口の振る舞いのまま 422）。字は scripts/ci/contract_shape.d/K-2067.py と同じ
UNEXPRESSIBLE_422 = {
    "createTicketImport": [
        "rows の数が表 ledger_limits の ticket_import_max を超える（欄 rows）",
        "rows の 1 行が { line, 列の値 } の形でない・line が 1 以上の整数でない・知らない欄・値が字でない・本文のほかの値が 2001 字以上（欄 rows.<n>.<欄>）",
        "mapping が JSON にして 16 KB を超える（欄 mapping）",
        "defaults に知らない欄・今は選べない種別か担当者・日付でないか今日より前の期限（欄 defaults.<欄>）",
    ],
}
NOT_NULL_ANSWERS = {f"{op}.file_name": "確かめる口が必ず入れる（file_name は必須の欄・K-2067。ticket_imports.file_name の列は null 可）"
                    for op in ("createTicketImport", "getTicketImport", "commitTicketImport")}
SUCCESS_STATUS = {"createTicketImport": 201, "commitTicketImport": 200}
_RESULT = ("TicketImportResult", {"id": "uuid", "scope_id": "uuid", "file_name": "string", "state": "string",
                                  "total": "integer", "ok_count": "integer", "error_count": "integer", "rows": "array"})
RESPONSES = {"createTicketImport": _RESULT, "getTicketImport": _RESULT, "commitTicketImport": _RESULT}


def _down(what, left):
    return {"status": 503, "code": "E-PAGE-003", "body": {"error": "dependency", "code": "E-PAGE-003"}, "errors": ["E-PAGE-003"],
            "trigger": f"{what}の途中で DB が落ちた・作る口が知らない答えを返した",
            "ears_form": f"UNWANTED: IF {what}の途中で Kaname の側が失敗したなら、Kaname は 503 と E-PAGE-003 を返し、{left}"}


ERRORS_4XX = {
    "createTicketImport": [
        {"status": 422, "code": "VALIDATION_ERROR", "body": {"error": "validation_failed", "details": []}, "errors": [],
         "trigger": "欄が無い・候補の外・行の形が違う・行の数が上限を超える・決めた値が今は選べない・知らない欄（strict）。使えない日付や名前は 422 にせず、その行の訳にする",
         "ears_form": "UNWANTED: IF 取り込みの体の形が決まりに合わないか行の数が上限を超えるなら、Kaname は 422 と欄ごとの理由を返し、下見もチケットも残さない"},
        _down("下見", "下見もチケットも残さない"),
    ],
    "getTicketImport": [_down("取り込みを読む", "何も変えない")],
    "commitTicketImport": [
        {"status": 409, "code": "E-IMP-001", "body": {"error": "conflict", "code": "E-IMP-001"}, "errors": ["E-IMP-001"],
         "trigger": "その下見の後に、同じ人が新しいファイルを入れ直した（前の下見はやめた物）",
         "ears_form": "UNWANTED: IF やめた取り込みを確定しようとしたなら、Kaname は 409 と E-IMP-001 を返し、チケットを 1 件も作らない"},
        _down("確定", "チケットを 1 件も残さない"),
    ],
}
