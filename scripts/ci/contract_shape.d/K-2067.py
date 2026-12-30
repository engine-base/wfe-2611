# K-2067 チケットを CSV で取り込む口の契約の形の表に足す分（K-325 の断片）。値域と文は 05_flow/screen_api.d/K-2067.py と同じ字の写し
REQUIRED_INPUTS = {"createTicketImport": {"scope_id", "file_name", "source", "on_unknown", "rows"}}
VALUE_RANGES = {
    "createTicketImport": {"file_name": {"minLength": 1, "maxLength": 255}, "source": {"enum": ["backlog", "generic"]},
                           "on_unknown": {"enum": ["skip", "default"]}, "rows": {"minItems": 1, "maxItems": 100000}},
}
UNEXPRESSIBLE_422 = {
    "createTicketImport": [
        "rows の数が表 ledger_limits の ticket_import_max を超える（欄 rows）",
        "rows の 1 行が { line, 列の値 } の形でない・line が 1 以上の整数でない・知らない欄・値が字でない・本文のほかの値が 2001 字以上（欄 rows.<n>.<欄>）",
        "mapping が JSON にして 16 KB を超える（欄 mapping）",
        "defaults に知らない欄・今は選べない種別か担当者・日付でないか今日より前の期限（欄 defaults.<欄>）",
    ],
}
NO_REQUIRED_INPUTS = {"commitTicketImport": "体は空（取り込みは道の id・K-2067）"}
