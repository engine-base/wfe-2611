# K-2069 グループの一覧の既定の見え方（D-220.3・行為 A58）。setScopeListView：グループのマネージャーが、一覧の見え方をグループの全員の既定にする・やめる。
#   on＝true なら group_by・density・sort・columns の 4 つが要る（今の見え方をそのまま渡す）。false なら既定をやめる（ほかの欄は送らない）。
#   読むのは外枠の口 getShell の groups[].list_view（無ければ null）と can_set_list_view。振る舞いの本体は apps/api/src/features/F7/shell/list-view.ts と 20261230140000_view_defaults.sql
SCREEN_API = {
    "tickets": [
        ("PUT", "/scopes/:id/list_view", "A58", "scopes", "setScopeListView", ["audit_events"]),
    ],
}

PERMS = {
    "setScopeListView": ("read", "そのグループのマネージャーと管理者（DB の関数が確かめる。見えるがマネージャーでない人は 403・見えないグループは 404・D-220.3）", False),
}

INPUTS = {
    "setScopeListView": ("ScopeListViewInput", {"on": "boolean", "group_by": "string", "density": "string", "sort": "string", "columns": "string[]"}),
}
REQUIRED_INPUTS = {"setScopeListView": ["on"]}

VALUE_RANGES = {
    "setScopeListView": {
        "group_by": {"enum": ["family", "stage", "assignee", "none"]},
        "density": {"enum": ["normal", "tight"]},
        "sort": {"enum": ["due_on", "start_on", "updated_at", "created_at"]},
        "columns": {"maxItems": 50, "items": {"type": "string", "pattern": "^[a-z_]{1,40}$"}},
    },
}

# 既定にするなら見え方の 4 つが要る
INPUT_RULES = {
    "setScopeListView": {"anyOf": [
        {"properties": {"on": {"enum": [False]}}},
        {"required": ["group_by", "density", "sort", "columns"]},
    ]},
}

RESPONSES = {"setScopeListView": ("ScopeListView", {"list_view": "object?"})}
SUCCESS_STATUS = {"setScopeListView": 200}

ERRORS_4XX = {
    "setScopeListView": [
        {"status": 403, "code": "FORBIDDEN", "body": {"error": "forbidden", "code": "FORBIDDEN"},
         "trigger": "そのグループは見えるが、マネージャーでも管理者でもない",
         "ears_form": "UNWANTED: IF そのグループのマネージャーでも管理者でもないなら、Kaname は 403 と FORBIDDEN を返し、既定の見え方を変えない"},
        {"status": 404, "code": "NOT_FOUND", "body": {"error": "not_found", "code": "NOT_FOUND"},
         "trigger": "グループが無い・消した・見えない・ほかの会社のグループ",
         "ears_form": "UNWANTED: IF グループが無い・見えないなら、Kaname は 404 と NOT_FOUND を返し、何も変えない"},
        {"status": 422, "code": "VALIDATION_ERROR", "body": {"error": "validation_failed", "details": []}, "errors": [],
         "trigger": "on が無い・on が true なのに見え方の欄が足りない・決めた言葉の外・知らない欄（strict）",
         "ears_form": "UNWANTED: IF 見え方の形が決まりに合わないなら、Kaname は 422 と欄ごとの理由を返し、既定の見え方を変えない"},
        {"status": 503, "code": "E-PAGE-003", "body": {"error": "unavailable", "code": "E-PAGE-003"}, "errors": ["E-PAGE-003"],
         "trigger": "書く所で DB が落ちた（1 つの処理なので何も変わらない）",
         "ears_form": "UNWANTED: IF 書く所で DB が落ちたなら、Kaname は 503 と E-PAGE-003 を返し、既定の見え方も証跡も変えない"},
    ],
}
