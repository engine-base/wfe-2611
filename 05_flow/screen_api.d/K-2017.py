# K-2017 今日の分（K-2037 からチケットの画面 /tickets の「今日やること」・行為 A55・A56・A14・A92・A50）。口 9 本（D-068・D-071・2026-12-28 の決め）：
#   getMyTaskDay・commitMyTaskDay・closeMyTaskDay（今日の分を読む・確定・締め）／getMyTaskNotes・requestMyTaskNote（申し送り・AI の候補・夕方の案・会話のまとめ）／
#   reportTaskNote（PC が案を返す・auth device）／updateTalkDigestItem（まとめの 1 行）／setTicketTaskMark（次の一手・目標の選び）／listMyTaskQueue（詰まっている・引き継げる仕事・目標が決まっていないチケット）。
#   別のデータは持たない：行はチケット。足すのは「今日の分の印」だけ。どれも本人の分だけで、見える・使えるは DB の関数の中で確かめる。
#   振る舞いの本体は apps/api/src/features/F7/task-day/ と packages/db/migrations/20261228100000_task_day.sql
#   表の欄は ER の実体の表だけを書く（app スキーマの表 task_day_items・ticket_task_marks・task_day_notes・talk_digest_items は実体にならない。前例 K-2022）
_W = ["audit_events"]

SCREEN_API = {
    "tickets": [
        ("GET", "/me/task-day", "A55", "daily_plans", "getMyTaskDay", ["tickets", "ticket_stages"]),
        ("PUT", "/me/task-day", "A55", "daily_plans", "commitMyTaskDay", ["tickets"] + _W),
        ("POST", "/me/task-day/close", "A56", "daily_plans", "closeMyTaskDay", ["tickets"] + _W),
        ("GET", "/me/task-day/notes", "A14", "daily_plans", "getMyTaskNotes", ["sessions"]),
        ("POST", "/me/task-day/notes", "A14|A92", "daily_plans", "requestMyTaskNote", ["bridge_jobs"] + _W),
        ("POST", "/bridge/jobs/:id/task-note", "A14|A92", "bridge_jobs", "reportTaskNote", ["daily_plans"] + _W),
        ("PATCH", "/me/talk-digest-items/:id", "A92", "daily_plans", "updateTalkDigestItem", list(_W)),
        ("PUT", "/tickets/:id/task-mark", "A50", "tickets", "setTicketTaskMark", ["goals"] + _W),
        ("GET", "/me/task-queue", "A50", "tickets", "listMyTaskQueue", ["approvals", "action_runs"]),
    ],
}

# 一覧の答えは並びでなく { view, counts, rows, more }（3 つの見え方の数を 1 回で返す）。cursor・limit・sort を契約に足さない
OBJECT_OPS = {"listMyTaskQueue": "一覧の答えは並びでなく { view, counts, rows, more }（K-2017・3 つの見え方の数を 1 回で返す）"}

_SELF = ("self", "本人の分だけ。閲覧のみの人はできない", False)
PERMS = {
    "getMyTaskDay": _SELF, "commitMyTaskDay": _SELF, "closeMyTaskDay": _SELF, "getMyTaskNotes": _SELF, "requestMyTaskNote": _SELF,
    "updateTalkDigestItem": _SELF, "listMyTaskQueue": _SELF,
    # 入口が :id のチケットを行の守りの中で読む（見えなければ 404・書けなければ 403）。閲覧のみ・目標の確かめは DB の関数 app.ticket_task_mark_set
    "setTicketTaskMark": ("write", "そのチケットを書ける人（担当者・書ける権限の人）。閲覧のみの人はできない", False),
    "reportTaskNote": ("device", "PC の印だけ。自分の PC が取った案の仕事の結果だけ返せる", False),
}

INPUTS = {
    "commitMyTaskDay": ("TaskDayCommitInput", {"date": "string", "ticket_ids": "uuid[]", "capacity_minutes": "integer?"}),
    "closeMyTaskDay": ("TaskDayCloseInput", {"date": "string", "moves": "array"}),
    "requestMyTaskNote": ("TaskNoteRequestInput", {"date": "string", "kind": "string"}),
    "reportTaskNote": ("TaskNoteResultInput", {"note": "object?", "failed": "string?"}),
    "updateTalkDigestItem": ("TalkDigestItemInput", {"state": "string", "title": "string", "note": "string", "raise_group_id": "uuid"}),
    "setTicketTaskMark": ("TicketTaskMarkInput", {"next_move": "string?", "goal_state": "string", "goal_id": "uuid"}),
}
REQUIRED_INPUTS = {
    "commitMyTaskDay": ["date", "ticket_ids"],
    "closeMyTaskDay": ["date"],
    "requestMyTaskNote": ["date", "kind"],
}
INPUT_RULES = {
    "reportTaskNote": {"oneOf": [{"required": ["note"]}, {"required": ["failed"]}]},
    "updateTalkDigestItem": {"anyOf": [{"required": ["state"]}, {"required": ["title"]}, {"required": ["note"]}, {"required": ["raise_group_id"]}]},
    "setTicketTaskMark": {"anyOf": [{"required": ["next_move"]}, {"required": ["goal_state"]}, {"required": ["goal_id"]}]},
}
# 入力の守りの大きさ（運営が変える値ではない）
_DATE = "^[0-9]{4}-[0-9]{2}-[0-9]{2}$"
VALUE_RANGES = {
    "commitMyTaskDay": {"date": {"pattern": _DATE}, "ticket_ids": {"maxItems": 50}, "capacity_minutes": {"minimum": 0, "maximum": 1440}},
    "closeMyTaskDay": {"date": {"pattern": _DATE}, "moves": {"maxItems": 50}},
    "requestMyTaskNote": {"date": {"pattern": _DATE}, "kind": {"enum": ["letter", "candidates", "evening", "digest"]}},
    "reportTaskNote": {"failed": {"minLength": 1, "maxLength": 400}},
    "updateTalkDigestItem": {"state": {"enum": ["kept", "removed", "sent"]}, "title": {"minLength": 1, "maxLength": 120}, "note": {"maxLength": 300}},
    "setTicketTaskMark": {"next_move": {"maxLength": 200}, "goal_state": {"enum": ["goal", "own", "none"]}},
}
QUERIES = {
    "getMyTaskDay": ["date"],
    "getMyTaskNotes": ["date"],
    "listMyTaskQueue": ["view"],
}
QUERY_RANGES = {
    "getMyTaskDay": {"date": {"pattern": _DATE}},
    "getMyTaskNotes": {"date": {"pattern": _DATE}},
    "listMyTaskQueue": {"view": {"enum": ["blocked", "pool", "orphan"]}},
}
NO_EMPTY_QUERIES = {"getMyTaskDay": ["date"], "getMyTaskNotes": ["date"], "listMyTaskQueue": ["view"]}
# 契約に書けない値の決まり（口の振る舞いのまま 422）。字は scripts/ci/contract_shape.d/K-2017.py と同じ
UNEXPRESSIBLE_422 = {
    "commitMyTaskDay": [
        "date が暦に無い日・今日の 31 日前より前・30 日より先（欄 date）",
        "ticket_ids に同じ id が 2 回在る（欄 ticket_ids）",
    ],
    "closeMyTaskDay": [
        "date が暦に無い日・今日の 31 日前より前・30 日より先（欄 date）",
        "moves の 1 行が { ticket_id, to } の形でない・to が tomorrow・drop でない・同じ ticket_id が 2 回（欄 moves.<n>）",
    ],
    "requestMyTaskNote": ["date が暦に無い日・今日の 31 日前より前・30 日より先（欄 date）"],
    "reportTaskNote": [
        "note の形がその案の種類の決まりに合わない（申し送り：lead・text・asides／候補：ticket_ids・text・suggest_ticket_id・suggest_label／夕方：lead・text・moves／まとめ：conversations・decisions・items）（欄 note）",
    ],
    "updateTalkDigestItem": ["title が前後の空白を落とすと空（欄 title）"],
    "setTicketTaskMark": [
        "goal_state が goal なのに goal_id が無い・goal_state が goal でないのに goal_id を付けた（欄 goal_id）",
    ],
}

_DAY = ("TaskDay", {"date": "string", "today": "string", "view": "string", "plan": "object", "items": "array", "candidates": "array", "more": "boolean"})
RESPONSES = {
    "getMyTaskDay": _DAY,
    "commitMyTaskDay": _DAY,
    "closeMyTaskDay": _DAY,
    "getMyTaskNotes": ("TaskNotes", {"date": "string", "pc": "string", "backlog": "object", "letter": "object", "candidates": "object",
                                     "evening": "object", "digest": "object"}),
    "requestMyTaskNote": ("TaskNoteRequested", {"job_id": "uuid", "kind": "string", "state": "string"}),
    "reportTaskNote": ("TaskNoteResult", {"state": "string"}),
    "updateTalkDigestItem": ("TalkDigestItem", {"id": "uuid", "group": "string", "title": "string", "note": "string", "state": "string",
                                                "raise_group_id": "uuid?"}),
    "setTicketTaskMark": ("TicketTaskMark", {"ticket_id": "uuid", "next_move": "string?", "goal_state": "string?", "goal": "object?"}),
    "listMyTaskQueue": ("TaskQueue", {"view": "string", "counts": "object", "rows": "array", "more": "boolean"}),
}

SUCCESS_STATUS = {
    "commitMyTaskDay": 200, "closeMyTaskDay": 200, "requestMyTaskNote": 201, "reportTaskNote": 200,
    "updateTalkDigestItem": 200, "setTicketTaskMark": 200,
}

RATES = {
    "getMyTaskDay": "120/min/user", "commitMyTaskDay": "30/min/user", "closeMyTaskDay": "30/min/user", "getMyTaskNotes": "120/min/user",
    "requestMyTaskNote": "6/min/user", "reportTaskNote": "60/min/device", "updateTalkDigestItem": "60/min/user",
    "setTicketTaskMark": "60/min/user", "listMyTaskQueue": "120/min/user",
}


def _c(code, trigger, form):   # 409 の断り
    return {"status": 409, "code": code, "body": {"error": "conflict", "code": code}, "errors": [code], "trigger": trigger, "ears_form": form}


def _v(trigger):   # 422 の断り
    return {"status": 422, "code": "VALIDATION_ERROR", "body": {"error": "validation_failed", "details": []}, "errors": [], "trigger": trigger,
            "ears_form": "UNWANTED: IF 入力の形が決まりに合わないなら、Kaname は 422 と欄ごとの理由を返し、何も変えない"}


_FORBIDDEN = {"status": 403, "code": "FORBIDDEN", "body": {"error": "forbidden", "code": "FORBIDDEN"}, "errors": [],
              "trigger": "会社の役が閲覧のみ・依頼する側・会社の人でない文脈",
              "ears_form": "UNWANTED: IF 閲覧のみの人か会社の人でないなら、Kaname は 403 を返し、何も変えない"}
_GONE = {"status": 404, "code": "NOT_FOUND", "body": {"error": "not_found", "code": "NOT_FOUND"}, "errors": [],
         "trigger": "指した物が無い・見えない・ほかの人の物（欄も details も付けない＝在るかを漏らさない）",
         "ears_form": "UNWANTED: IF 指した物が無いか見えないなら、Kaname は 404 を返し、在るかを漏らさず何も変えない"}
_DOWN = {"status": 503, "code": "E-PAGE-003", "body": {"error": "dependency", "code": "E-PAGE-003"}, "errors": ["E-PAGE-003"],
         "trigger": "今日の分を読み書きする DB の関数が使えない・書けない（1 つの取引なので何も残らない）",
         "ears_form": "UNWANTED: IF 今日の分を読み書きできないなら、Kaname は 503 と E-PAGE-003 を返し、何も残さない"}
_CLOSED = _c("E-TASK-003", "その日はもう締めた", "UNWANTED: IF その日をもう締めてあるなら、Kaname は 409 と E-TASK-003 を返し、計画も証跡も変えない")
_BADTICKET = _c("E-TASK-002", "選べないチケットが在る（自分の担当でない・見えない・消した・終えた・その日の残りに無い）。どのチケットかは答えない",
                "UNWANTED: IF 選べないチケットが在るなら、Kaname は 409 と E-TASK-002 を返し、計画も証跡も変えない")
_DATE_T = "date が YYYY-MM-DD の形でない・暦に無い日・今日の 31 日前より前・30 日より先"
ERRORS_4XX = {
    "getMyTaskDay": [dict(_FORBIDDEN), _v(_DATE_T + "・知らない名前の問い合わせ"), dict(_DOWN)],
    "commitMyTaskDay": [
        dict(_FORBIDDEN),
        _c("E-TASK-001", "確定する日が今日より前", "UNWANTED: IF 確定する日が今日より前なら、Kaname は 409 と E-TASK-001 を返し、計画を作らない"),
        dict(_BADTICKET), dict(_CLOSED),
        _v(_DATE_T + "／ticket_ids が無い・51 個以上・uuid でない・同じ id が 2 回／capacity_minutes が 0〜1440 の整数でない／知らない欄（strict）"),
        dict(_DOWN)],
    "closeMyTaskDay": [
        dict(_FORBIDDEN), dict(_BADTICKET), dict(_CLOSED),
        _c("E-TASK-004", "その日の計画が無い・まだ確定していない・先の日", "UNWANTED: IF その日をまだ締められないなら、Kaname は 409 と E-TASK-004 を返し、計画も証跡も変えない"),
        _v(_DATE_T + "／moves が並びでない・51 個以上・1 行の形・to が tomorrow・drop でない・同じ ticket_id が 2 回／知らない欄（strict）"),
        dict(_DOWN)],
    "getMyTaskNotes": [dict(_FORBIDDEN), _v(_DATE_T + "・知らない名前の問い合わせ"), dict(_DOWN)],
    "requestMyTaskNote": [
        dict(_FORBIDDEN),
        _c("E-TASK-011", "今日でない日の案を頼んだ", "UNWANTED: IF 今日でない日の案を頼んだなら、Kaname は 409 と E-TASK-011 を返し、仕事を積まない"),
        _c("E-TASK-012", "頼んだ人の PC がつながっていない", "UNWANTED: IF 頼んだ人の PC がつながっていないなら、Kaname は 409 と E-TASK-012 を返し、仕事を積まない"),
        _c("E-TASK-013", "同じ日・同じ種類の案を作っている途中（10 分以内）", "UNWANTED: IF 同じ案を作っている途中なら、Kaname は 409 と E-TASK-013 を返し、仕事を積まない"),
        _c("E-TASK-014", "確定していない日・締めた日の夕方の案を頼んだ", "UNWANTED: IF 確定していない日の夕方の案を頼んだなら、Kaname は 409 と E-TASK-014 を返し、仕事を積まない"),
        _v(_DATE_T + "／kind が letter・candidates・evening・digest でない／知らない欄（strict）"),
        dict(_DOWN)],
    "reportTaskNote": [
        {"status": 401, "code": "UNAUTHENTICATED", "body": {"error": "unauthenticated", "code": "UNAUTHENTICATED"},
         "trigger": "PC の印が無い・形の違う印・失効した PC の印・人のセッション",
         "ears_form": "UNWANTED: IF PC の印が無いか失効しているなら、Kaname は 401 を返し、何も書かない"},
        {"status": 403, "code": "FORBIDDEN", "body": {"error": "forbidden", "code": "FORBIDDEN"},
         "trigger": "画面のログインの人・ゲストの文脈（PC の印でない）",
         "ears_form": "UNWANTED: IF PC の印でない人が結果を返そうとしたなら、Kaname は 403 を返し、何も書かない"},
        {"status": 404, "code": "E-TASK-020", "body": {"error": "not_found", "code": "E-TASK-020"}, "errors": ["E-TASK-020"],
         "trigger": "仕事が無い・この PC が受け取った物でない・案の仕事でない・動いていない（待っている・もう終わった）（在るかを漏らさない・欄と details なし）",
         "ears_form": "UNWANTED: IF この PC が受け取った動いている案の仕事でないなら、Kaname は 404 と E-TASK-020 を返し、何も書かない"},
        {**_v("note と failed の両方・どちらも無い／note の形・長さがその案の種類の決まりに合わない／知らない欄／failed が空か 401 字以上／:id が uuid でない"),
         "ears_form": "UNWANTED: IF 返した案が決まりに合わないなら、Kaname は 422 と欄ごとの理由を返し、仕事も案も変えない"},
        dict(_DOWN)],
    "updateTalkDigestItem": [
        dict(_FORBIDDEN), dict(_GONE),
        _c("E-TASK-030", "その行にできない変え方（上で変わったこと・送った後に戻す・学んだこと以外の題を直す・上げる行でない物の上げ先 ほか）",
           "UNWANTED: IF その行にできない変え方なら、Kaname は 409 と E-TASK-030 を返し、行も証跡も変えない"),
        _v("変える欄が 1 つも無い／state が kept・removed・sent でない／title が空・121 字以上／note が 301 字以上／raise_group_id・:id が uuid でない／知らない欄（strict）"),
        dict(_DOWN)],
    "setTicketTaskMark": [
        dict(_FORBIDDEN), dict(_GONE),
        _c("E-TASK-040", "goal_id の目標が無い・別の会社・終わった目標", "UNWANTED: IF 選んだ目標が使えないなら、Kaname は 409 と E-TASK-040 を返し、印も証跡も変えない"),
        _v("変える欄が 1 つも無い／next_move が 201 字以上／goal_state が goal・own・none でない／goal_state が goal なのに goal_id が無い・goal でないのに goal_id を付けた／goal_id・:id が uuid でない／知らない欄（strict）"),
        dict(_DOWN)],
    "listMyTaskQueue": [dict(_FORBIDDEN), _v("view が無い・blocked・pool・orphan でない・知らない名前の問い合わせ"), dict(_DOWN)],
}
