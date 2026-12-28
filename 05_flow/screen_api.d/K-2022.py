# K-2022 チケットのくり返しと使うスキル（画面 /tickets/:id・/tickets/:id/repeat・/tickets?new=1・/tickets の印と絞り込み）
#   getTicketRepeat（読む）／setTicketRepeat（決める・切る）／pauseTicketRepeat（止める・再開する）／listTicketRepeats（見えるくり返しの決まりの一覧）／
#   setTicketSkill（このチケットで使うスキルを選ぶ・外す）
#   決まり・回・使うスキル・休みの日はスキーマ app の表（アプリの役は直に触れない）。読み書きは DB の関数（app.ticket_repeat_*・app.ticket_skill_set）だけ。
#   道の :id はチケット。入口の行の守りは tickets（見える・書ける）。決まりを持てる人の境（書ける、かつグループの edit）は DB の関数が確かめる。
#   数（1 回に作る回・一覧の件数 など）はコードに書かない（DB の関数 app.ticket_repeat_limits の 1 か所）
SCREEN_API = {
    # 頁 /tickets/:id/repeat（本体の詳細・作る小窓の行も同じ口を呼ぶ）
    "ticket-repeat": [
        ("GET", "/tickets/:id/repeat", "A139", "tickets", "getTicketRepeat", ["audit_events"]),
        ("PUT", "/tickets/:id/repeat", "A139", "tickets", "setTicketRepeat", ["audit_events"]),
        ("POST", "/tickets/:id/repeat/pause", "A139", "tickets", "pauseTicketRepeat", ["audit_events"]),
        ("PUT", "/tickets/:id/skill", "A140", "tickets", "setTicketSkill", ["audit_events", "distributions", "tenant_distributions"]),
    ],
    # 一覧の印と絞り込み
    "tickets": [
        ("GET", "/ticket-repeats", "A139", "tickets", "listTicketRepeats", ["audit_events"]),
    ],
}

PERMS = {
    "getTicketRepeat": ("read", "そのチケットが見える人（読む前に、動かす人本人の時刻を過ぎた回を作る）", False),
    "setTicketRepeat": ("write", "チケットを書けて、そのグループの tickets の edit を持つ人（チケットを作る口と同じ境。担当者なだけの人は 403）", False),
    "pauseTicketRepeat": ("write", "同上", False),
    "listTicketRepeats": ("read", "会社のメンバー（見えるチケットの決まりだけが出る）", False),
    "setTicketSkill": ("write", "同上（決める口と同じ境）", False),
}

INPUTS = {
    "setTicketRepeat": ("TicketRepeatInput", {
        "on": "boolean", "version": "integer", "unit": "string", "weekdays": "array", "month_day": "string",
        "interval_n": "integer", "interval_unit": "string", "time": "string", "from_on": "string", "until_on": "string?",
        "holiday": "string"}),
    "pauseTicketRepeat": ("TicketRepeatPauseInput", {"paused": "boolean", "version": "integer"}),
    "setTicketSkill": ("TicketSkillInput", {"skill_id": "uuid?"}),
}
REQUIRED_INPUTS = {
    "setTicketRepeat": ["on", "version"],
    "pauseTicketRepeat": ["paused", "version"],
    "setTicketSkill": ["skill_id"],
}
_DATE = "^[0-9]{4}-[0-9]{2}-[0-9]{2}$"
VALUE_RANGES = {
    "setTicketRepeat": {
        "version": {"minimum": 0},
        "unit": {"enum": ["daily", "weekly", "monthly", "interval"]},
        "weekdays": {"items": {"type": "integer", "minimum": 0, "maximum": 6}, "maxItems": 7},
        "month_day": {"pattern": "^([1-9]|[12][0-9]|3[01]|last)$"},
        "interval_n": {"minimum": 1, "maximum": 365},
        "interval_unit": {"enum": ["day", "week"]},
        "time": {"pattern": "^([01][0-9]|2[0-3]):[0-5][0-9]$"},
        # 形だけ（暦に無い日は口が 422 にする）
        "from_on": {"pattern": _DATE},
        "until_on": {"pattern": _DATE},
        "holiday": {"enum": ["run", "prev", "next", "skip"]},
    },
    "pauseTicketRepeat": {"version": {"minimum": 0}},
}
# 契約に書けない値の決まり（on の値とくり返し方で必須が変わる・口の振る舞いのまま 422）。字は scripts/ci/contract_shape.d/K-2022.py と同じ
UNEXPRESSIBLE_422 = {
    "setTicketRepeat": [
        "on が true で unit・time・from_on・holiday のどれかが無い（その欄）",
        "unit が weekly で weekdays が無いか空・同じ曜日が 2 回（欄 weekdays）",
        "unit が monthly で month_day が無い（欄 month_day）",
        "unit が interval で interval_n か interval_unit が無い・interval_unit が week で interval_n が 53 以上（その欄）",
        "from_on・until_on が暦に無い日・until_on が from_on より前（その欄）",
    ],
}

# くり返しの決まりと、その周りの値（鍵ちょうど 25）。決めた事が無いチケットは「入れた時の最初の決め」と version 0 を返す
_REPEAT = ("TicketRepeat", {
    "ticket_id": "uuid", "number": "string", "title": "string", "on": "boolean", "paused": "boolean", "unit": "string",
    "weekdays": "array", "month_day": "string", "interval_n": "integer", "interval_unit": "string", "time": "string",
    "from_on": "string", "until_on": "string?", "holiday": "string", "next_kind": "string", "next_run_at": "string?",
    "runner_name": "string?", "version": "integer", "can_edit": "boolean", "origin": "object?", "runs": "array",
    "rest_days": "array", "now_ymd": "string", "now_time": "string", "skill": "object?"})
# 一覧の 1 行（鍵ちょうど 12）
_ROW = ("TicketRepeatRow", {
    "ticket_id": "uuid", "number": "string", "title": "string", "unit": "string", "weekdays": "array", "month_day": "string",
    "interval_n": "integer", "interval_unit": "string", "time": "string", "paused": "boolean", "next_kind": "string",
    "next_run_at": "string?"})
RESPONSES = {
    "getTicketRepeat": _REPEAT,
    "setTicketRepeat": _REPEAT,
    "pauseTicketRepeat": _REPEAT,
    "listTicketRepeats": _ROW,
    "setTicketSkill": _REPEAT,
}
META = {
    "listTicketRepeats": {"count": "integer", "limit": "integer"},
}
QUERIES = {
    "listTicketRepeats": [],
}
LIST_DETAILS = {
    "listTicketRepeats": {"sort": False, "desc": "取得（tickets）— 見えるチケットのくり返しの決まり（次に動く時刻の早い順・止めている物は後。件数の上限は DB の関数が持つ）",
                          "meta": "{ count, limit }"},
}

SUCCESS_STATUS = {"setTicketRepeat": 200, "pauseTicketRepeat": 200, "setTicketSkill": 200}

RATES = {
    "getTicketRepeat": "60/min/user",
    "listTicketRepeats": "60/min/user",
    "setTicketRepeat": "30/min/user",
    "pauseTicketRepeat": "30/min/user",
    "setTicketSkill": "30/min/user",
}

_FORBIDDEN = {"status": 403, "code": "FORBIDDEN", "body": {"error": "forbidden", "code": "FORBIDDEN"}, "errors": [],
              "trigger": "チケットは見えるが決まりを持てない人（読むだけの人・担当者だがグループの edit を持たない人）",
              "ears_form": "UNWANTED: IF 決まりを持てない人なら、Kaname は 403 を返し、決まりも証跡も変えない"}
_GONE = {"status": 404, "code": "NOT_FOUND", "body": {"error": "not_found", "code": "NOT_FOUND"}, "errors": [],
         "trigger": "チケットが無い・見えない・ほかの会社の物・消された（欄も details も付けない＝在るかを漏らさない）",
         "ears_form": "UNWANTED: IF チケットが無いか見えないなら、Kaname は 404 を返し、在るかを漏らさず何も変えない"}
_VERSION = {"status": 409, "code": "E-RPT-002", "body": {"error": "conflict", "code": "E-RPT-002"}, "errors": ["E-RPT-002"],
            "trigger": "送った version が今と違う（先にほかの人が決まりを変えた）",
            "ears_form": "UNWANTED: IF 送った version が今と違うなら、Kaname は 409 と E-RPT-002 を返し、決まりも証跡も変えない"}
_INVALID = {"status": 422, "code": "VALIDATION_ERROR", "body": {"error": "validation_failed", "details": []}, "errors": [],
            "trigger": "要る欄が無い・型や形が決まりの外・知らない欄（strict）・:id が uuid でない",
            "ears_form": "UNWANTED: IF 入力の形が決まりに合わないなら、Kaname は 422 と欄ごとの理由を返し、何も変えない"}
_DOWN = {"status": 503, "code": "E-PAGE-003", "body": {"error": "dependency", "code": "E-PAGE-003"}, "errors": ["E-PAGE-003"],
         "trigger": "くり返しを読み書きする DB の関数が使えない・書けない（1 つの取引なので何も残らない）",
         "ears_form": "UNWANTED: IF くり返しを読み書きできないなら、Kaname は 503 と E-PAGE-003 を返し、何も残さない"}


def _conflict(code, trigger, ears):
    return {"status": 409, "code": code, "body": {"error": "conflict", "code": code}, "errors": [code], "trigger": trigger,
            "ears_form": f"UNWANTED: IF {ears}なら、Kaname は 409 と {code} を返し、何も変えない"}


ERRORS_4XX = {
    "getTicketRepeat": [dict(_GONE), dict(_INVALID), dict(_DOWN)],
    "setTicketRepeat": [
        dict(_FORBIDDEN), dict(_GONE),
        _conflict("E-RPT-001", "完了したチケットにくり返しを入れようとした", "チケットが完了している"),
        dict(_VERSION),
        _conflict("E-RPT-003", "くり返しで出来た回のチケットにくり返しを入れようとした", "そのチケットが動いた回のチケット"),
        dict(_INVALID), dict(_DOWN),
    ],
    "pauseTicketRepeat": [
        dict(_FORBIDDEN), dict(_GONE), dict(_VERSION),
        _conflict("E-RPT-004", "くり返していないチケット（決めた事が無い・切った）を止めよう・再開しようとした", "そのチケットがくり返していない"),
        dict(_INVALID), dict(_DOWN),
    ],
    "listTicketRepeats": [dict(_DOWN)],
    "setTicketSkill": [
        dict(_FORBIDDEN), dict(_GONE),
        _conflict("E-RPT-005", "今の会社で使えないスキル（配られていない・管理者が全員に使わせない設定にした・消された・スキルでない配るもの）を選んだ",
                  "選んだスキルが今の会社で使えない"),
        _conflict("E-RPT-006", "完了したチケットの使うスキルを変えようとした", "チケットが完了している"),
        dict(_INVALID), dict(_DOWN),
    ],
}
