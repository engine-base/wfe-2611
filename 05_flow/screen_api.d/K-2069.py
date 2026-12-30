# K-2069 グループの一覧の既定の見え方（D-220.3・行為 A58）。setScopeListView：グループのマネージャーが、一覧の見え方をグループの全員の既定にする・やめる。
#   on＝true なら group_by・density・sort・columns の 4 つが要る（今の見え方をそのまま渡す）。false なら既定をやめる（ほかの欄は送らない）。
#   読むのは外枠の口 getShell の groups[].list_view（無ければ null）と can_set_list_view。振る舞いの本体は apps/api/src/features/F7/shell/list-view.ts と 20261230140000_view_defaults.sql
# editTicketArtifact（D-220.5・行為 A15）：作業中に戻した後の「自分で直す」。承認待ちの間の editApproval と同じ体で、承認の行の代わりにチケットを指す。
#   今の担当者が最後の成果物を直すと新しい版になり、AI の実行は人が引き取った形になる。本体は apps/api/src/features/F5/more/ticket-edit.ts
SCREEN_API = {
    "tickets": [
        ("PUT", "/scopes/:id/list_view", "A58", "scopes", "setScopeListView", ["audit_events"]),
        ("POST", "/tickets/:id/artifacts/edit", "A15", "tickets", "editTicketArtifact", ["ticket_sections", "ticket_section_versions", "action_runs", "audit_events"]),
    ],
}

PERMS = {
    "setScopeListView": ("read", "そのグループのマネージャーと管理者（DB の関数が確かめる。見えるがマネージャーでない人は 403・見えないグループは 404・D-220.3）", False),
    "editTicketArtifact": ("write", "そのチケットの今の担当者だけ（入口は書ける人。担当者かは DB の関数が確かめて 403・D-220.5）", False),
}

INPUTS = {
    "setScopeListView": ("ScopeListViewInput", {"on": "boolean", "group_by": "string", "density": "string", "sort": "string", "columns": "string[]"}),
    "editTicketArtifact": ("TicketArtifactEditInput", {"text": "string", "version": "integer"}),
}
REQUIRED_INPUTS = {"setScopeListView": ["on"], "editTicketArtifact": ["text", "version"]}

VALUE_RANGES = {
    "setScopeListView": {
        "group_by": {"enum": ["family", "stage", "assignee", "none"]},
        "density": {"enum": ["normal", "tight"]},
        "sort": {"enum": ["due_on", "start_on", "updated_at", "created_at"]},
        "columns": {"maxItems": 50, "items": {"type": "string", "pattern": "^[a-z_]{1,40}$"}},
    },
    # text は空白（全角も）だけでない・長さの上限は書かない（D-130.3）。version は 1 以上
    "editTicketArtifact": {
        "text": {"pattern": "\\S"},
        "version": {"minimum": 1},
    },
}

# 既定にするなら見え方の 4 つが要る
INPUT_RULES = {
    "setScopeListView": {"anyOf": [
        {"properties": {"on": {"enum": [False]}}},
        {"required": ["group_by", "density", "sort", "columns"]},
    ]},
}

RESPONSES = {
    "setScopeListView": ("ScopeListView", {"list_view": "object?"}),
    "editTicketArtifact": ("TicketArtifactEdited", {"ticket_id": "string", "version": "integer", "edited_at": "string"}),
}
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
    "editTicketArtifact": [
        {"status": 403, "code": "FORBIDDEN", "body": {"error": "forbidden", "code": "FORBIDDEN"},
         "trigger": "今の担当者でない人・今のメンバーでない人・チケットを書けない人が成果物を直そうとした",
         "ears_form": "UNWANTED: IF そのチケットの担当者でない人が成果物を直そうとしたなら、Kaname は 403 を返し、成果物の版もやり取りも変えない"},
        {"status": 404, "code": "NOT_FOUND", "body": {"error": "not_found", "code": "NOT_FOUND"},
         "trigger": "別の会社・見えない・無い id・消したチケット・成果物がまだ無いチケット",
         "ears_form": "UNWANTED: IF 見えないチケットか成果物の無いチケットを直そうとしたなら、Kaname は 404 を返し、何も変えない"},
        {"status": 409, "code": "E-APR-020", "body": {"error": "conflict", "code": "E-APR-020", "current_version": 2}, "errors": ["E-APR-020"],
         "trigger": "直す前に読んだ版が古い（先に別の画面で直していた・同じ版で同時に 2 つ来た負けた方）",
         "ears_form": "UNWANTED: IF 直す前に読んだ版が今の版でないなら、Kaname は 409 と E-APR-020 と今の版を返し、成果物を変えない"},
        {"status": 409, "code": "E-APR-021", "body": {"error": "conflict", "code": "E-APR-021"}, "errors": ["E-APR-021"],
         "trigger": "今の成果物と同じ字を送った（何も変えていない）",
         "ears_form": "UNWANTED: IF 今の成果物と同じ字を送ったなら、Kaname は 409 と E-APR-021 を返し、版もやり取りも証跡も増やさない"},
        {"status": 409, "code": "E-STP-002", "body": {"error": "conflict", "code": "E-STP-002"}, "errors": ["E-STP-002"],
         "trigger": "承認待ち・完了のチケット、承認の後の実行が走っているチケットの成果物を直そうとした",
         "ears_form": "UNWANTED: IF チケットが承認待ちか完了か承認の後の実行の間なら、Kaname は 409 と E-STP-002 を返し、成果物の版を増やさない"},
        {"status": 422, "code": "VALIDATION_ERROR", "body": {"error": "validation_failed", "details": []}, "errors": [],
         "trigger": "text か version が無い・text が文字でない・空白だけ・NUL を含む・version が 1 以上の整数でない・体に知らない項目（strict）",
         "ears_form": "UNWANTED: IF 入力が決まりに合わないなら、Kaname は 422 と欄ごとの理由を返し、何も変えない"},
        {"status": 503, "code": "E-PAGE-003", "body": {"error": "dependency", "code": "E-PAGE-003"}, "errors": ["E-PAGE-003"],
         "trigger": "直す DB の関数が使えない・守りの判定が例外・証跡が書けない・DB が落ちた（取引ごと戻る）",
         "ears_form": "UNWANTED: IF 直す関数か守りの判定か証跡の書き込みか DB が落ちたなら、Kaname は 503 と E-PAGE-003 を返し、成果物の版もやり取りも証跡も変えない"},
    ],
}
