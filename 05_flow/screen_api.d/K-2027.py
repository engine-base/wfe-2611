# K-2027 退会する（画面 /settings/close・行為 A42・D-200.6）。口 3 本：
#   getWorkspaceClosure（退会の今・消える物・残る物・保持の記録 を 1 回で読む）／
#   requestWorkspaceClosure（名前を打って申し込む・全員のセッションと Claude からの接続を切る）／
#   cancelWorkspaceClosure（取り消せる期間の中に取り消す）。
#   入口の言葉は write（口の中で app.workspace_can('delete_workspace') を見る・ワークスペースを消す手続き K-830 と同じ）。
#   申し込む・取り消すは本人確認を取り直す。名前は正確に比べる（合わないのは DB の中身で決まるので 409・E-WS-030）。
#   取り消せる期間の日数は表 account_close_settings の値（数を決め打ちにしない）。期間の後に消すのは消す仕事（app.account_close_erase）。
#   振る舞いの本体は apps/api/src/features/F10/account-close/ と 20261227231000_account_close_functions.sql
SCREEN_API = {
    "account-close": [
        ("GET", "/workspace/closure", "A42", "account_events", "getWorkspaceClosure", ["retention_holds"]),
        ("POST", "/workspace/closure", "A42", "account_events", "requestWorkspaceClosure", ["audit_events"]),
        ("DELETE", "/workspace/closure", "A42", "account_events", "cancelWorkspaceClosure", ["audit_events"]),
    ],
}

PERMS = {
    "getWorkspaceClosure": ("write", "口の中で消す権限（workspace_can の delete_workspace）を見る（既定は管理者・D-154.83）。無ければ 403（K-2027）", False),
    "requestWorkspaceClosure": ("write", "同上。名前を打って確かめ、本人確認を取り直す。取り消せる期間の後にデータが消える（D-200.6）", True),
    "cancelWorkspaceClosure": ("write", "同上（取り消せる期間の中・申し込んだ人でなくてもよい）。本人確認を取り直す", True),
}

INPUTS = {
    "requestWorkspaceClosure": ("WorkspaceClosureInput", {"confirm_name": "string"}),
}
REQUIRED_INPUTS = {
    "requestWorkspaceClosure": ["confirm_name"],
}
VALUE_RANGES = {
    "requestWorkspaceClosure": {
        "confirm_name": {"minLength": 1, "maxLength": 100},
    },
}

# 読む口：workspace { id, name }・closure { status（none・pending・overdue）, requested_at, erase_at, days_left, grace_days, requested_by }・
#   legacy_deletion（前からの消す手続きが進んでいる）・erased / kept（消える物・残る物の並び）・holds（保持の記録）。
# 申し込む・取り消す：closure の今（申し込みは sessions_cut・grants_cut の数も）
RESPONSES = {
    "getWorkspaceClosure": ("WorkspaceClosureView", {"workspace": "object", "closure": "object", "legacy_deletion": "boolean",
                                                     "erased": "array", "kept": "array", "holds": "array"}),
    "requestWorkspaceClosure": ("WorkspaceClosure", {"closure": "object", "cut": "object"}),
    "cancelWorkspaceClosure": ("WorkspaceClosure", {"closure": "object"}),
}

# 申し込んでも作る物を返さない（手続きの今を返す）ので 200
SUCCESS_STATUS = {"requestWorkspaceClosure": 200}

RATES = {
    "getWorkspaceClosure": "60/min/user",
}

_FORBIDDEN = {"status": 403, "code": "FORBIDDEN", "body": {"error": "forbidden", "code": "FORBIDDEN"},
              "trigger": "消す権限が無い（app.workspace_can('delete_workspace') が不可）",
              "ears_form": "UNWANTED: IF 消す権限の無い人が呼んだなら、Kaname は 403 を返し、手続きもセッションも接続も記録も変えない"}
_STEP_UP = {"status": 403, "code": "STEP_UP_REQUIRED", "body": {"error": "step_up_required", "code": "STEP_UP_REQUIRED"},
            "trigger": "本人確認の取り直しが直前の決まった時間の内に無い",
            "ears_form": "UNWANTED: IF 本人確認の取り直しが無いなら、Kaname は 403 と STEP_UP_REQUIRED を返し、手続きを変えない"}
_DOWN = {"status": 503, "code": "E-PAGE-003", "body": {"error": "unavailable", "code": "E-PAGE-003"}, "errors": ["E-PAGE-003"],
         "trigger": "手続き・記録を読み書きする DB が落ちた（取引ごと戻る）",
         "ears_form": "UNWANTED: IF 手続きを読み書きする DB が落ちたなら、Kaname は 503 と E-PAGE-003 を返し、何も残さない"}
ERRORS_4XX = {
    "getWorkspaceClosure": [dict(_FORBIDDEN), dict(_DOWN)],
    "requestWorkspaceClosure": [
        dict(_FORBIDDEN),
        dict(_STEP_UP),
        {"status": 409, "code": "E-WS-030", "body": {"error": "conflict", "code": "E-WS-030"}, "errors": ["E-WS-030", "E-WS-040", "E-WS-043"],
         "trigger": "打った名前が今の名前と正確に同じでない（E-WS-030）／すでに退会の手続き中（E-WS-040・同時に申し込んだ 2 本目も）／"
                    "前からのワークスペースを消す手続きが進んでいる（E-WS-043）",
         "ears_form": "UNWANTED: IF 打った名前が合わないか、すでに退会か消す手続きが進んでいるなら、Kaname は 409 を返し、手続きもセッションも接続も記録も変えない"},
        {"status": 422, "code": "VALIDATION_ERROR", "body": {"error": "validation_failed", "code": "VALIDATION_ERROR"},
         "trigger": "名前の欄が無い・文字でない・空・NUL を含む・101 字以上・知らない欄（strict）",
         "ears_form": "UNWANTED: IF 入力の形が決まりに合わないなら、Kaname は 422 を返し、手続きを始めない"},
        dict(_DOWN),
    ],
    "cancelWorkspaceClosure": [
        dict(_FORBIDDEN),
        dict(_STEP_UP),
        {"status": 409, "code": "E-WS-042", "body": {"error": "conflict", "code": "E-WS-042"}, "errors": ["E-WS-042", "E-WS-041"],
         "trigger": "退会の手続き中でない（E-WS-042）／取り消せる期間を過ぎた（E-WS-041）",
         "ears_form": "UNWANTED: IF 退会の手続き中でないか、取り消せる期間を過ぎたなら、Kaname は 409 を返し、手続きも記録も変えない"},
        dict(_DOWN),
    ],
}
