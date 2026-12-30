# K-2066 ファイルを付ける口の契約の形の表に足す分（K-325 の断片）。値域と文は 05_flow/screen_api.d/K-2066.py と同じ字の写し
REQUIRED_INPUTS = {"startAttachmentUpload": {"name", "size", "mime"}}
NO_REQUIRED_INPUTS = {}
PATH_PATTERNS = {}
VALUE_RANGES = {
    "startAttachmentUpload": {"name": {"pattern": "\\S", "maxLength": 255}, "mime": {"pattern": "\\S", "maxLength": 255}, "size": {"minimum": 0}},
}
UNEXPRESSIBLE_422 = {
    "startAttachmentUpload": [
        "大きさが、今その会社に効く 1 つの上限を超える（E-ATT-001・上限は getAttachmentRules の max_bytes）",
        "名前のどこかの拡張子が、断る形式の並びに在る（E-ATT-002・並びは getAttachmentRules の blocked_extensions）",
        "大きさが 0（E-ATT-003）",
    ],
    **{op: ["attachment_ids の数が、決まった数を超える（E-ATT-005・数は getAttachmentRules の max_files）"]
       for op in ("updateTicketBody", "createTicketMessage", "sendConversationMessage", "sendTicketAgentMessage", "sendDraftMessage")},   # createTicket の分は K-424.py が持つ
}
AGENT_ANSWERS = {}
