# K-1957 印を出す日数を会社が決める（updateWorkspaceSignals・PATCH /workspace/signals・D-125.97・Kaname の中のチケット DEV-88）
#   due_soon_days（期限間近の印・初めは 2）・stuck_hold_days（保留が続いたら詰まり・初めは 7）・stuck_reply_days（渡しの返事が無いと詰まり・初めは 3）
#   どれか 1 つ以上を送る。送らない欄は変えない。読むのは getWorkspaceSettings の signals（K-827.py）
INPUTS = {
    "updateWorkspaceSignals": ("WorkspaceSignalsInput", {"due_soon_days": "integer", "stuck_hold_days": "integer", "stuck_reply_days": "integer"}),
}

RESPONSES = {
    "updateWorkspaceSignals": ("WorkspaceSignals", {"due_soon_days": "integer", "stuck_hold_days": "integer", "stuck_reply_days": "integer"}),
}

VALUE_RANGES = {
    "updateWorkspaceSignals": {
        "due_soon_days": {"minimum": 1, "maximum": 90},
        "stuck_hold_days": {"minimum": 1, "maximum": 90},
        "stuck_reply_days": {"minimum": 1, "maximum": 90},
    },
}

INPUT_RULES = {
    "updateWorkspaceSignals": {"anyOf": [{"required": ["due_soon_days"]}, {"required": ["stuck_hold_days"]}, {"required": ["stuck_reply_days"]}]},
}

ERRORS_4XX = {
    "updateWorkspaceSignals": [
        {"status": 403, "code": "FORBIDDEN", "body": {"error": "forbidden", "code": "FORBIDDEN"},
         "trigger": "管理者でない（マネージャー・メンバー・閲覧のみ・「誰ができるか」で可になった人）",
         "ears_form": "UNWANTED: IF 管理者でない人が印を出す日数を変えようとしたなら、Kaname は 403 を返し、値も記録も変えない"},
        {"status": 422, "code": "VALIDATION_ERROR", "body": {"error": "validation_failed", "code": "VALIDATION_ERROR"},
         "trigger": "空の体・1〜90 の整数でない値（0・91・小数・字・null）・知らない欄（strict）",
         "ears_form": "UNWANTED: IF 入力が決まりに合わないなら、Kaname は 422 を返し、値も記録も変えない"},
        {"status": 503, "code": "E-PAGE-003", "body": {"error": "unavailable", "code": "E-PAGE-003"}, "errors": ["E-PAGE-003"],
         "trigger": "値と記録を書く DB が落ちた",
         "ears_form": "UNWANTED: IF 値と記録を書く DB が落ちたなら、Kaname は 503 と E-PAGE-003 を返し、値も記録も残さない"},
    ],
}
