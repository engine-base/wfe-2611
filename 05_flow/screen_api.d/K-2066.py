# K-2066 ファイルを付ける（D-218・行為 A90・A101・A125）。新しい口は 5 本：
#   startAttachmentUpload（上げ先と 1 回だけの印を出す）／getAttachmentRules（今その会社に効く決まりと使っている量）／getAttachmentFile（社内の人が開く）／
#   getPortalAttachmentFile（ゲストが開く）／removeTicketAttachment（本文に付けた物を外す）。
#   付けるのは前からの口 6 本（createTicket・updateTicketBody・createTicketMessage・sendConversationMessage・sendTicketAgentMessage・sendDraftMessage）の attachment_ids。
#   体（ファイル）は口を通さず、3MB ずつ upload_url へ置く。上げ終わりの受け口 POST /api/uploads/attachments/:token/done は契約の口の外（apps/api/src/uploads/route.ts）。
#   大きさ・数・断る拡張子・合計・日数は表とプランの値で決まる。契約に上限の数を書かない（今の値は getAttachmentRules の答え）。
#   振る舞いの本体は apps/api/src/features/F4/attachments/ と 20261230120000_ticket_attachments.sql
SCREEN_API = {
    "clone-chat": [
        ("POST", "/attachments/uploads", "A90", "attachments", "startAttachmentUpload", ["attachment_settings", "plan_versions"]),
        ("GET", "/attachments/settings", "A90", "attachment_settings", "getAttachmentRules", ["attachments", "plan_versions"]),
        ("GET", "/attachments/:id/file", "A90", "attachments", "getAttachmentFile", ["tickets", "ticket_messages", "conversations", "messages"]),
    ],
    "tickets": [
        ("DELETE", "/tickets/:id/attachments/:attachment_id", "A101", "attachments", "removeTicketAttachment", ["tickets", "audit_events"]),
    ],
    "portal": [
        ("GET", "/portal/attachments/:id/file", "A125", "attachments", "getPortalAttachmentFile", ["ticket_messages", "ticket_guest_shares"]),
    ],
}

PERMS = {
    "startAttachmentUpload": ("self", "社内の人。上げた物は、どこかに付けるまで上げた本人だけの物（scope_id を送る時は見えるグループだけ）", False),
    "getAttachmentRules": ("read", "社内の人", False),
    "getAttachmentFile": ("read", "付いた先（チケット・やり取り・自分の会話）が見える人だけ。まだ付けていない物は上げた本人だけ。判定は DB の関数 app.attachment_seen", False),
    "removeTicketAttachment": ("write", "そのチケットに書ける人（本文を直せる人と同じ）。完了したチケットは外せない", False),
    "getPortalAttachmentFile": ("client", "いま自分に見えている書き込みに付いた物だけ（見せる前・消した・ほかのグループの物は見えない）", False),
}

INPUTS = {
    "startAttachmentUpload": ("AttachmentUploadInput", {"scope_id": "uuid?", "name": "string", "size": "integer", "mime": "string"}),
}
REQUIRED_INPUTS = {
    "startAttachmentUpload": ["name", "size", "mime"],
}
# size の 0 は形の誤りでなく、空のファイルの断り（E-ATT-003）で答える
VALUE_RANGES = {
    "startAttachmentUpload": {"name": {"pattern": "\\S", "maxLength": 255}, "mime": {"pattern": "\\S", "maxLength": 255}, "size": {"minimum": 0}},
}

# 契約に書けない値の決まり（表とプランの値で決まる）。字は scripts/ci/contract_shape.d/K-2066.py と同じ
UNEXPRESSIBLE_422 = {
    "startAttachmentUpload": [
        "大きさが、今その会社に効く 1 つの上限を超える（E-ATT-001・上限は getAttachmentRules の max_bytes）",
        "名前のどこかの拡張子が、断る形式の並びに在る（E-ATT-002・並びは getAttachmentRules の blocked_extensions）",
        "大きさが 0（E-ATT-003）",
    ],
    **{op: ["attachment_ids の数が、決まった数を超える（E-ATT-005・数は getAttachmentRules の max_files）"]
       for op in ("updateTicketBody", "createTicketMessage", "sendConversationMessage", "sendTicketAgentMessage", "sendDraftMessage")},   # createTicket の分は K-424.py が持つ
}

_FILE = {"url": "string", "expires_at": "string", "name": "string", "mime": "string"}
RESPONSES = {
    "startAttachmentUpload": ("AttachmentUploadStarted", {"upload_url": "string", "done_url": "string", "expires_at": "string", "max_bytes": "integer"}),
    # total_bytes_limit が null は上限なし。unattached_days は、上げただけで付けていない物を使える日数
    "getAttachmentRules": ("AttachmentRules", {"max_bytes": "integer", "max_files": "integer", "blocked_extensions": "string[]",
                                               "total_bytes_limit": "integer?", "total_bytes_used": "integer", "unattached_days": "integer"}),
    "getAttachmentFile": ("AttachmentFile", dict(_FILE)),
    "getPortalAttachmentFile": ("AttachmentFile", dict(_FILE)),
    "removeTicketAttachment": ("TicketAttachmentRemoved", {"id": "uuid"}),
}
# 開ける物は上げ終わった物だけで、名前と種類は上げる口が必ず入れる（attachments の列は null 可・K144-SHAPE-013）
_SET = "上げる口 startAttachmentUpload が必ず入れ、開けるのは上げ終わった物だけ（attachments の列は null 可）"
NOT_NULL_ANSWERS = {f"{op}.{col}": _SET for op in ("getAttachmentFile", "getPortalAttachmentFile") for col in ("name", "mime")}
NOT_NULL_ANSWERS["listConversationMessages.attachments"] = "DB の関数 app.message_attachments が coalesce で空の並び [] にそろえて返し、null にはしない（messages.attachments は null 可）"
SUCCESS_STATUS = {"startAttachmentUpload": 201}
RATES = {"startAttachmentUpload": "60/min/user", "getAttachmentRules": "120/min/user"}


def _att(status, n, error, trigger, ears):
    code = "E-ATT-%03d" % n
    return {"status": status, "code": code, "body": {"error": error, "code": code}, "errors": [code], "trigger": trigger, "ears_form": "UNWANTED: IF " + ears}


_DOWN = {"status": 503, "code": "E-PAGE-003", "body": {"error": "unavailable", "code": "E-PAGE-003"}, "errors": ["E-PAGE-003"],
         "trigger": "DB か置き場の関門が使えない",
         "ears_form": "UNWANTED: IF ファイルの行か置き場が使えないなら、Kaname は 503 と E-PAGE-003 を返し、何も変えない"}
_GONE = {"status": 404, "code": "NOT_FOUND", "body": {"error": "not_found", "code": "NOT_FOUND"}, "errors": [],
         "trigger": "無い・見えない・別の会社・消した・まだ上がっていない・付けないまま期限が過ぎた（在るかを漏らさない）",
         "ears_form": "UNWANTED: IF ファイルが無いか見えないなら、Kaname は 404 を返し、在るかも名前も漏らさない"}

ERRORS_4XX = {
    "startAttachmentUpload": [
        _att(409, 4, "conflict", "使っている量（上げ途中も数える）と合わせると、プランの合計の量を超える",
             "会社のファイルの合計がプランの量を超えるなら、Kaname は 409 と E-ATT-004 を返し、何も作らない"),
        {"status": 404, "code": "NOT_FOUND", "body": {"error": "not_found", "code": "NOT_FOUND"}, "errors": [],
         "trigger": "送ったグループが無い・見えない・別の会社",
         "ears_form": "UNWANTED: IF 送ったグループが無いか見えないなら、Kaname は 404 を返し、在るかを漏らさず何も作らない"},
        _att(422, 1, "too_large", "今その会社に効く 1 つの大きさを超えている。detail は { max_bytes }",
             "ファイルが 1 つの大きさの上限より大きいなら、Kaname は 422 と E-ATT-001 と上限を返し、何も作らない"),
        _att(422, 2, "unsupported_media_type", "名前のどこかの拡張子が、断る形式の並びに在る",
             "実行できる形式のファイルなら、Kaname は 422 と E-ATT-002 を返し、何も作らない"),
        _att(422, 3, "validation_failed", "大きさが 0",
             "ファイルの中身が空なら、Kaname は 422 と E-ATT-003 を返し、何も作らない"),
        {"status": 422, "code": "VALIDATION_ERROR", "body": {"error": "validation_failed", "details": []}, "errors": [],
         "trigger": "欄が無い・型が違う・空白だけ・長すぎる・負の大きさ・知らない欄（strict）",
         "ears_form": "UNWANTED: IF 入力の形が決まりに合わないなら、Kaname は 422 と欄ごとの理由を返し、何も作らない"},
        dict(_DOWN),
    ],
    "getAttachmentRules": [dict(_DOWN)],
    "getAttachmentFile": [dict(_GONE), dict(_DOWN)],
    "getPortalAttachmentFile": [dict(_GONE), dict(_DOWN)],
    "removeTicketAttachment": [
        {"status": 404, "code": "NOT_FOUND", "body": {"error": "not_found", "code": "NOT_FOUND"}, "errors": [],
         "trigger": "チケットが無い・見えない・消した／そのチケットの本文に付いた物でない（ほかのチケット・やり取りの物・もう外した）",
         "ears_form": "UNWANTED: IF チケットか、その本文に付いたファイルが無いなら、Kaname は 404 を返し、何も外さない"},
        {"status": 409, "code": "E-SEC-005", "body": {"error": "conflict", "code": "E-SEC-005"}, "errors": ["E-SEC-005"],
         "trigger": "完了したチケット（本文を直す口と同じ）",
         "ears_form": "UNWANTED: IF 完了したチケットのファイルを外そうとしたなら、Kaname は 409 と E-SEC-005 を返し、何も外さない"},
        dict(_DOWN),
    ],
}
