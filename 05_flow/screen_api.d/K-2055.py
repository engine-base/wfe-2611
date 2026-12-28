# K-2055 まとめて変える口（bulkUpdateTickets・D-211）
#   体：ticket_ids（1〜50 件）と、変える欄をちょうど 1 つ（担当者・期限・親チケット）と reason（担当者と期限では必須・親には付けない）
#   1 件ずつ・1 件ごとの取引で変える。守りは 1 件ずつの口（updateTicket・createTicketHandover）の物のまま
#   答え：updated ＝ { id, number, title, state: changed（変えた）｜same（もうその値）｜asked（引き継ぎを頼んだ・相手が受けるまで担当者は変わらない） }
#         skipped ＝ { id, number?, title?, code, message }（見えない・無い物は number・title が null）
INPUTS = {
    "bulkUpdateTickets": ("TicketsBulkInput", {"ticket_ids": "uuid[]", "assignee_member_id": "uuid", "due_on": "string?", "parent_ticket_id": "uuid?", "reason": "string"}),
}

REQUIRED_INPUTS = {
    "bulkUpdateTickets": ["ticket_ids"],
}

# due_on の形は K-387.py の updateTicket の due_on と同じ字（暦にある日付・1〜9999 年）
_NOT_BLANK = r"[^\s\u0000-\u001f\u007f-\u009f]"
_Y = r"(?:000[1-9]|00[1-9][0-9]|0[1-9][0-9]{2}|[1-9][0-9]{3})"
_LEAP = r"(?:[0-9]{2}(?:0[48]|[2468][048]|[13579][26])|(?:0[48]|[2468][048]|[13579][26])00)"
_DATE = rf"^(?:{_Y}-(?:0[13578]|1[02])-(?:0[1-9]|[12][0-9]|3[01])|{_Y}-(?:0[469]|11)-(?:0[1-9]|[12][0-9]|30)|{_Y}-02-(?:0[1-9]|1[0-9]|2[0-8])|{_LEAP}-02-29)$"
VALUE_RANGES = {
    "bulkUpdateTickets": {"ticket_ids": {"minItems": 1, "maxItems": 50}, "due_on": {"pattern": _DATE}, "reason": {"pattern": _NOT_BLANK}},
}

INPUT_RULES = {
    "bulkUpdateTickets": {"oneOf": [
        {"required": ["assignee_member_id", "reason"], "not": {"anyOf": [{"required": ["due_on"]}, {"required": ["parent_ticket_id"]}]}},
        {"required": ["due_on", "reason"], "properties": {"reason": {"type": "string", "maxLength": 200}}, "not": {"anyOf": [{"required": ["assignee_member_id"]}, {"required": ["parent_ticket_id"]}]}},
        {"required": ["parent_ticket_id"], "not": {"anyOf": [{"required": ["assignee_member_id"]}, {"required": ["due_on"]}, {"required": ["reason"]}]}},
    ]},
}

# 答えの形 BulkResult（updated・skipped の並び）は本体 screen_api.py の RESPONSES の行のまま（同じ鍵を 2 か所に書かない）

ERRORS_4XX = {
    "bulkUpdateTickets": [
        {"status": 422, "code": "VALIDATION_ERROR", "body": {"error": "validation_failed", "details": []}, "errors": [],
         "trigger": "ticket_ids が無い・空・51 件以上・uuid でない／変える欄が無い・2 つ以上／期限が暦に無い日／親を変えるのに reason を付けた／知らない欄",
         "ears_form": "UNWANTED: IF まとめて変える体の形が誤っているなら、Kaname は 422 と欄ごとの理由を返し、1 件も変えない"},
        {"status": 422, "code": "E-HND-007", "body": {"error": "validation", "code": "E-HND-007"}, "errors": ["E-HND-007", "E-HND-013", "E-DUE-001", "E-DUE-002"],
         "trigger": "担当者を変えるのに理由が無い・空白だけ（E-HND-007）・相手が無い（E-HND-013）／期限を変えるのに理由が無い（E-DUE-001）・200 文字を超える（E-DUE-002）",
         "ears_form": "UNWANTED: IF 担当者か期限をまとめて変えるのに理由か相手が無いなら、Kaname は 422 と欄つきの番号を返し、1 件も変えない"},
        {"status": 503, "code": "E-PAGE-003", "body": {"error": "dependency", "code": "E-PAGE-003"}, "errors": ["E-PAGE-003"],
         "trigger": "選んだチケットを読む DB が落ちた・選んだ全部が Kaname の側の失敗で 1 件も変えられなかった（一部だけの失敗は 201 で skipped に入る）",
         "ears_form": "UNWANTED: IF 選んだチケットを読めないか全部が Kaname の側で失敗したなら、Kaname は 503 と E-PAGE-003 を返し、1 件も変えない"},
    ],
}
