# K-2053 目標（画面 /goals・行為 A22・A54）・目標の配分（/goals/:id/allocation・A23）・目標を改訂する（/goals/:id/edit・A29・A52）。口 18 本（D-209・D-032・D-034・D-035・D-061・D-063）
#   見える・直せる・版・冪等・証跡は DB の関数の中で確かめる（行に結ぶ決まり perm.row は付けない：会社の根の目標をグループの人が決まりに沿って読む・
#   配られた本人だけが答える、が行の守りだけでは決まらないため。scripts/ci/row_rules.mjs の ROW_EXEMPT_FIELDS）。
#   数（積み上げ・割合・まだ配っていない分・逆算の案）はサーバーだけが計算する。自分のAI の案は、頼んだ人の PC（Bridge）の仕事で作り submitGoalAiResult が受ける。
#   表の欄は ER の実体の表だけを書く（app スキーマの表 goal_entries・goal_layer_rules・goal_ai_notes・ticket_task_marks は実体にならない。前例 K-2017）。
#   振る舞いの本体は apps/api/src/features/V2/goals/ と packages/db/migrations/20261229130000〜130100
_W = ["audit_events"]
_G = "goals"

SCREEN_API = {
    "goals": [
        ("GET", "/goals", "A22|A54", _G, "listGoals", ["goal_allocations", "units", "scopes", "layers", "members", "tickets"]),
        ("POST", "/goals", "A22", _G, "createGoal", ["goal_versions", "units", "scopes", "members"] + _W),
        ("PATCH", "/goals/:id", "A22", _G, "updateGoal", ["goal_versions", "goal_allocations"] + _W),
        ("GET", "/goals/:id/trend", "A22", _G, "getGoalTrend", ["tickets"]),
        ("POST", "/goals/:id/entries", "A22", _G, "recordGoalActual", list(_W)),
        ("DELETE", "/goal-entries/:id", "A22", _G, "removeGoalActual", list(_W)),
        ("POST", "/goal-units", "A22|A23", "units", "createGoalUnit", list(_W)),
        ("POST", "/goals/:id/answer", "A22", "goal_allocations", "answerGoalAllocation", [_G, "goal_versions"] + _W),
        ("POST", "/goal-notes", "A22|A29|A52", _G, "requestGoalNote", ["bridge_jobs"] + _W),
        ("POST", "/bridge/jobs/:id/goal-result", "A22|A29|A52", "bridge_jobs", "submitGoalAiResult", list(_W)),
    ],
    "goal-allocation": [
        ("GET", "/goals/:id/allocation", "A23", "goal_allocations", "getGoalAllocation", [_G, "units", "scopes", "layers", "members"]),
        ("PUT", "/goals/:id/allocation", "A23", "goal_allocations", "allocateGoal", [_G, "goal_versions"] + _W),
        ("PUT", "/goal-rules", "A23", _G, "setGoalLayerRule", ["scopes", "layers"] + _W),
    ],
    "goal-edit": [
        ("GET", "/goals/:id/revision", "A29|A52", "goal_versions", "getGoalRevision", [_G, "goal_allocations", "tickets"]),
        ("POST", "/goals/:id/revisions", "A29", "goal_versions", "reviseGoal", [_G, "goal_allocations", "units"] + _W),
        ("POST", "/goals/:id/cascade", "A29", "goal_allocations", "applyGoalCascade", [_G, "goal_versions"] + _W),
        ("POST", "/goals/:id/end", "A52", _G, "endGoal", ["goal_allocations"] + _W),
        ("POST", "/goals/:id/links", "A52", "tickets", "moveGoalLinks", [_G] + _W),
    ],
}

# 一覧の答えは並びでなく、画面 1 枚に要る物を 1 回で返す（木の行は data.rows）。cursor・limit・sort を契約に足さない
OBJECT_OPS = {"listGoals": "目標の画面 1 枚の答え（木の行・グループ・単位・結んだチケット・紐づかない仕事・施策・着地の読み）を 1 つの形で返す（K-2053）"}

_SEE = "その目標が見える人（層ごとの「見せる相手」の決まり。見えなければ 404。依頼する人・ゲストは 403）"
_EDIT = "その目標を直せる人（会社の根＝管理者・グループ＝そのマネージャー・人と自分のAI＝本人とそのグループのマネージャー。DB の関数が確かめる。見えるだけの人は 403・見えなければ 404）"
PERMS = {
    "listGoals": ("read", "会社のメンバー（見える目標だけが返る。依頼する人・ゲストは 403）", False),
    "createGoal": ("write", "会社の根の目標は管理者・グループの目標はそのマネージャー・人の目標は本人かそのマネージャー・自分のAI の目標は本人（DB の関数が確かめる）", False),
    "updateGoal": ("write", _EDIT, False),
    "getGoalTrend": ("read", _SEE, False),
    "recordGoalActual": ("write", _EDIT, False),
    "removeGoalActual": ("write", _EDIT, False),
    "createGoalUnit": ("write", "会社のメンバー（閲覧のみの人・ゲストはできない）", False),
    "answerGoalAllocation": ("write", "配られた本人（グループの目標はそのマネージャー）だけ", False),
    "requestGoalNote": ("write", _SEE + "。自分の PC がつながっている時だけ", False),
    "submitGoalAiResult": ("device", "PC の印だけ。自分の PC が取った目標の仕事の結果だけ返せる", False),
    "getGoalAllocation": ("read", _SEE, False),
    "allocateGoal": ("write", _EDIT, False),
    "setGoalLayerRule": ("write", "会社の層の決まりは管理者・グループの見せる範囲はそのマネージャーも（DB の関数が確かめる）", False),
    "getGoalRevision": ("read", _SEE, False),
    "reviseGoal": ("write", _EDIT + "。上から配られた数は、配った側だけ", False),
    "applyGoalCascade": ("write", _EDIT, False),
    "endGoal": ("write", _EDIT + "。上から配られた目標は、配った側だけ", False),
    "moveGoalLinks": ("write", "その目標が見えて、動かすチケットを書ける人", False),
}

_PERIOD = {"target_value": "number?", "unit": "string?", "period_start": "string?", "period_end": "string?"}
_LINK = {"rollup_kind": "string?", "factor": "number?", "note": "string?"}
INPUTS = {
    "createGoal": ("GoalCreateInput", {"owner_kind": "string", "owner_scope_id": "uuid?", "owner_member_id": "uuid?", "parent_id": "uuid?", "title": "string",
                                       "why": "string?", **_PERIOD, "actual_from": "string", "entry_mode": "string", **_LINK}),
    "updateGoal": ("GoalUpdateInput", {"version": "integer", "title": "string", "why": "string?", "actual_from": "string", "entry_mode": "string",
                                       "hand_mode": "string?", "show_to": "string?", "parent_id": "uuid?", **_LINK}),
    "recordGoalActual": ("GoalActualInput", {"occurred_on": "string", "value": "number", "note": "string?"}),
    "createGoalUnit": ("GoalUnitInput", {"label": "string", "symbol": "string?", "decimals": "integer"}),
    "answerGoalAllocation": ("GoalAnswerInput", {"answer": "string"}),
    "requestGoalNote": ("GoalNoteRequestInput", {"kind": "string", "goal_id": "uuid?"}),
    "submitGoalAiResult": ("GoalAiResultInput", {"result": "object?", "failed": "string?"}),
    "allocateGoal": ("GoalAllocateInput", {"alloc_version": "integer", "rows": "array"}),
    "setGoalLayerRule": ("GoalLayerRuleInput", {"key": "string", "version": "integer", "show_to": "string", "down": "string", "side": "string", "hand_mode": "string"}),
    "reviseGoal": ("GoalReviseInput", {"version": "integer", **_PERIOD, "reason": "string?"}),
    "applyGoalCascade": ("GoalCascadeInput", {"version": "integer"}),
    "endGoal": ("GoalEndInput", {"version": "integer"}),
    "moveGoalLinks": ("GoalLinksInput", {"items": "array"}),
}
REQUIRED_INPUTS = {
    "createGoal": ["title"],
    "updateGoal": ["version"],
    "recordGoalActual": ["occurred_on", "value"],
    "createGoalUnit": ["label"],
    "answerGoalAllocation": ["answer"],
    "requestGoalNote": ["kind"],
    "allocateGoal": ["alloc_version", "rows"],
    "setGoalLayerRule": ["key", "version"],
    "reviseGoal": ["version"],
    "applyGoalCascade": ["version"],
    "endGoal": ["version"],
    "moveGoalLinks": ["items"],
}
INPUT_RULES = {
    "submitGoalAiResult": {"oneOf": [{"required": ["result"]}, {"required": ["failed"]}]},
}
# 入力の守りの大きさ（運営が変える値ではない）。apps/api/src/features/V2/goals/input.ts と同じ
_MAX = 1000000000000000
_ROLL = {"enum": ["sum", "avg", "convert", "none", None]}
_FROM = {"enum": ["manual", "tickets"]}
_MODE = {"enum": ["add", "latest"]}
_HAND = ["agree", "direct"]
_SHOW = ["top", "managers", "group", "owner", "all"]
_TITLE = {"minLength": 1, "maxLength": 80}
_NUM = {"minimum": 0, "maximum": _MAX}
_LINK_R = {"rollup_kind": _ROLL, "factor": {"minimum": 0, "maximum": _MAX}, "note": {"maxLength": 200}}
_VER = {"minimum": 1}
_DATE = {"pattern": "^[0-9]{4}-[0-9]{2}-[0-9]{2}$"}
_TERM = {"period_start": _DATE, "period_end": _DATE}
VALUE_RANGES = {
    "createGoal": {"owner_kind": {"enum": ["scope", "member", "ai"]}, "title": _TITLE, "why": {"maxLength": 1000}, "target_value": _NUM,
                   "unit": {"maxLength": 20}, **_TERM, "actual_from": _FROM, "entry_mode": _MODE, **_LINK_R},
    "updateGoal": {"version": _VER, "title": _TITLE, "why": {"maxLength": 1000}, "actual_from": _FROM, "entry_mode": _MODE,
                   "hand_mode": {"enum": _HAND + [None]}, "show_to": {"enum": _SHOW + [None]}, **_LINK_R},
    "recordGoalActual": {"occurred_on": _DATE, "value": {"minimum": -_MAX, "maximum": _MAX}, "note": {"maxLength": 400}},
    "createGoalUnit": {"label": {"minLength": 1, "maxLength": 20}, "symbol": {"maxLength": 20}, "decimals": {"minimum": 0, "maximum": 6}},
    "answerGoalAllocation": {"answer": {"enum": ["agree", "decline"]}},
    "requestGoalNote": {"kind": {"enum": ["goal_landing", "goal_cascade", "goal_settle"]}},
    "submitGoalAiResult": {"failed": {"minLength": 1, "maxLength": 400}},
    "allocateGoal": {"alloc_version": {"minimum": 0}, "rows": {"minItems": 1, "maxItems": 500}},
    "setGoalLayerRule": {"key": {"minLength": 1, "maxLength": 80}, "version": {"minimum": 0}, "show_to": {"enum": _SHOW},
                         "down": {"enum": ["all", "groups", "members", "ai", "none"]}, "side": {"enum": ["show", "hide"]}, "hand_mode": {"enum": _HAND}},
    "reviseGoal": {"version": _VER, "target_value": _NUM, "unit": {"maxLength": 20}, **_TERM, "reason": {"maxLength": 400}},
    "applyGoalCascade": {"version": _VER},
    "endGoal": {"version": _VER},
    "moveGoalLinks": {"items": {"minItems": 1, "maxItems": 500}},
}
# 契約に書けない値の決まり（口の振る舞いのまま 422）。字は scripts/ci/contract_shape.d/K-2053.py と同じ
UNEXPRESSIBLE_422 = {
    "createGoal": [
        "title が前後の空白を落とすと空（欄 title）",
        "period_start・period_end が暦に無い日・終わりが始まりより前（欄 period_start・period_end）",
        "factor が 0・rollup_kind が convert なのに factor が無い（欄 factor）",
    ],
    "updateGoal": [
        "title が前後の空白を落とすと空（欄 title）",
        "factor が 0・rollup_kind が convert なのに factor が無い（欄 factor）",
    ],
    "recordGoalActual": [
        "occurred_on が暦に無い日（欄 occurred_on）・今日より先の日（欄 value）",
    ],
    "createGoalUnit": ["label が前後の空白を落とすと空（欄 label）"],
    "requestGoalNote": ["goal_landing に goal_id を付ける・ほかの 2 つに goal_id が無い（欄 goal_id）"],
    "submitGoalAiResult": ["result の形が仕事の種類の決まりに合わない（着地：text／逆算：text・rows／振り分け：text・items）（欄 result）"],
    "allocateGoal": ["rows の 1 行が { key, value } の形でない・key が scope・member・ai と id の形でない・value が負か上限を超える・同じ key が 2 回（欄 rows）"],
    "setGoalLayerRule": ["その鍵に無い欄を渡す（グループに hand_mode・個人と自分のAI に down と side・層に show_to）（欄 key）"],
    "reviseGoal": ["period_start・period_end が暦に無い日・終わりが始まりより前（欄 period_start・period_end）"],
    "moveGoalLinks": ["items の 1 行が { ticket_id, to, goal_id? } の形でない・to が retarget なのに goal_id が無い・同じチケットが 2 回（欄 items）"],
}

# 木の 1 行（rows・children・linkable・goal）の鍵は app.goal_rows の列（migrations/20261229130000）
RESPONSES = {
    "listGoals": ("GoalBoard", {"today": "string", "pc": "boolean", "member_id": "uuid", "ai_name": "string", "role": "string", "layers": "array", "groups": "array",
                                "units": "array", "shows": "array", "tickets": "array", "loose_count": "integer", "loose": "array", "rows": "array", "plan": "array", "spend": "array",
                                "landing": "object?"}),
    "createGoal": ("GoalCreated", {"id": "uuid"}),
    "updateGoal": ("GoalUpdated", {"id": "uuid"}),
    "getGoalTrend": ("GoalTrend", {"goal_id": "uuid", "today": "string", "landing": "number?", "points": "array", "months": "array", "entries": "array"}),
    "recordGoalActual": ("GoalActual", {"id": "uuid"}),
    "removeGoalActual": ("GoalActualRemoved", {"id": "uuid"}),
    "createGoalUnit": ("GoalUnit", {"id": "uuid", "label": "string", "symbol": "string", "decimals": "integer"}),
    "answerGoalAllocation": ("GoalAnswered", {"agreement": "string"}),
    "requestGoalNote": ("GoalNoteRequested", {"job_id": "uuid", "kind": "string", "state": "string"}),
    "submitGoalAiResult": ("GoalAiResult", {"state": "string"}),
    "getGoalAllocation": ("GoalAllocationView", {"goal_id": "uuid", "version": "integer", "alloc_version": "integer", "hand_mode": "string?", "show_to": "string?",
                                                 "can_edit": "boolean", "pc": "boolean", "can_layers": "boolean", "receivers": "array", "visibility": "array",
                                                 "modes": "array", "units": "array", "goal": "object", "children": "array", "linkable": "array"}),
    "allocateGoal": ("GoalAllocated", {"changed": "integer", "waiting": "integer", "alloc_version": "integer"}),
    "setGoalLayerRule": ("GoalLayerRule", {"key": "string", "version": "integer"}),
    "getGoalRevision": ("GoalRevision", {"goal_id": "uuid", "version": "integer", "can_edit": "boolean", "ended_at": "string?", "pc": "boolean", "ai_name": "string",
                                         "versions": "array", "tickets": "array", "goal": "object", "rows": "array", "target": "number?", "cascade": "array",
                                         "cascade_note": "object?", "settle_note": "object?", "plan": "array", "targets": "array"}),
    "reviseGoal": ("GoalRevised", {"id": "uuid", "version": "integer"}),
    "applyGoalCascade": ("GoalCascaded", {"changed": "integer", "waiting": "integer"}),
    "endGoal": ("GoalEnded", {"id": "uuid", "ended": "integer"}),
    "moveGoalLinks": ("GoalLinksMoved", {"moved": "integer"}),
}
# 表では null を許すが、口は null を返さない欄（根拠は migrations/20261229130100 の関数）
NOT_NULL_ANSWERS = {
    "createGoalUnit.symbol": "足す関数 app.goal_unit_create が、記号の無い単位には名前を入れて必ず文字で返す（K-2053）",
    "createGoalUnit.decimals": "足す関数 app.goal_unit_create が、0〜6 の数でない桁を断ってから書く（K-2053）",
    "getGoalAllocation.goal_id": "道の :id の目標そのもの。見えない・無い目標は 404 で、答えに null の目標は無い（K-2053）",
    "getGoalRevision.goal_id": "道の :id の目標そのもの。見えない・無い目標は 404 で、答えに null の目標は無い（K-2053）",
}
QUERIES = {"getGoalRevision": ["target"]}
QUERY_RANGES = {"getGoalRevision": {"target": {"pattern": "^[0-9]{1,15}([.][0-9]{1,6})?$"}}}   # 改訂の前に、この数で逆算の案を見る

SUCCESS_STATUS = {
    "createGoal": 201, "updateGoal": 200, "recordGoalActual": 201, "removeGoalActual": 200, "createGoalUnit": 201, "answerGoalAllocation": 200,
    "requestGoalNote": 201, "submitGoalAiResult": 200, "allocateGoal": 200, "setGoalLayerRule": 200, "reviseGoal": 201, "applyGoalCascade": 200,
    "endGoal": 200, "moveGoalLinks": 200,
}
_READ, _WRITE = "120/min/user", "60/min/user"
RATES = {
    "listGoals": _READ, "getGoalTrend": _READ, "getGoalAllocation": _READ, "getGoalRevision": _READ,
    "createGoal": _WRITE, "updateGoal": _WRITE, "recordGoalActual": _WRITE, "removeGoalActual": _WRITE, "createGoalUnit": _WRITE,
    "answerGoalAllocation": _WRITE, "allocateGoal": _WRITE, "setGoalLayerRule": _WRITE, "reviseGoal": _WRITE, "applyGoalCascade": "20/min/user",
    "endGoal": _WRITE, "moveGoalLinks": _WRITE, "requestGoalNote": "10/min/user", "submitGoalAiResult": "60/min/device",
}


def _c(code, trigger, then):   # 409 の断り
    return {"status": 409, "code": code, "body": {"error": "conflict", "code": code}, "errors": [code], "trigger": trigger,
            "ears_form": f"UNWANTED: IF {trigger}なら、Kaname は 409 と {code} を返し、{then}"}


def _v(trigger):   # 422 の断り
    return {"status": 422, "code": "VALIDATION_ERROR", "body": {"error": "validation_failed", "details": []}, "errors": [], "trigger": trigger,
            "ears_form": "UNWANTED: IF 入力の形が決まりに合わないなら、Kaname は 422 と欄ごとの理由を返し、何も変えない"}


_FORBIDDEN = {"status": 403, "code": "FORBIDDEN", "body": {"error": "forbidden", "code": "FORBIDDEN"}, "errors": [],
              "trigger": "ゲスト・閲覧のみの人・目標は見えるが直せない人",
              "ears_form": "UNWANTED: IF その操作ができない人なら、Kaname は 403 を返し、何も変えない"}
_NOREAD = {**_FORBIDDEN, "trigger": "ゲスト（依頼する人）が読む", "ears_form": "UNWANTED: IF ゲストが目標を読もうとするなら、Kaname は 403 を返し、題も数も返さない"}
_GONE = {"status": 404, "code": "NOT_FOUND", "body": {"error": "not_found", "code": "NOT_FOUND"}, "errors": [],
         "trigger": "目標・実績の記録が無い・見えない・別の会社の物・消した（在るかを漏らさない）",
         "ears_form": "UNWANTED: IF 指した物が無いか見えないなら、Kaname は 404 を返し、在るかを漏らさず何も変えない"}
_DOWN = {"status": 503, "code": "E-PAGE-003", "body": {"error": "dependency", "code": "E-PAGE-003"}, "errors": ["E-PAGE-003"],
         "trigger": "目標を読み書きする DB の関数が使えない・書けない（1 つの取引なので何も残らない）",
         "ears_form": "UNWANTED: IF 目標を読み書きできないなら、Kaname は 503 と E-PAGE-003 を返し、何も残さない"}
_STALE = _c("E-GOAL-001", "渡した版が今の版と違う（先にほかの人が変えた・同時に 2 本）", "目標も版の記録も変えない")
_PARENT = _c("E-GOAL-002", "上の目標が無い・直せない・終えた・自分の下の目標", "つながない")
_OWNER = _c("E-GOAL-003", "持ち主か配る先が、この会社のグループ・メンバーでない・その目標から配れない", "何も作らない")
_UNIT = _c("E-GOAL-004", "足してつなぐ目標どうしの単位が違う", "何も変えない")
_ALLOC = _c("E-GOAL-005", "上から配られた目標の数・つなぎ先を、配られた側が変えようとする", "何も変えない")
_ENDED = _c("E-GOAL-007", "その目標はもう終えている", "何も変えない")
_NOPC = _c("E-GOAL-009", "頼んだ人の PC がつながっていない", "仕事を積まない")
_BUSY = _c("E-GOAL-010", "同じ目標の同じ案を作っている途中", "仕事を積まない")
_ID = ":id が uuid でない"
_WR = [dict(_FORBIDDEN), dict(_GONE), dict(_ENDED)]
ERRORS_4XX = {
    "listGoals": [dict(_NOREAD), dict(_DOWN)],
    "getGoalTrend": [dict(_GONE), _v(_ID), dict(_DOWN)],
    "getGoalAllocation": [dict(_GONE), _v(_ID), dict(_DOWN)],
    "getGoalRevision": [dict(_GONE), _v(_ID + "・target が 0 以上の数でない"), dict(_DOWN)],
    "createGoal": [dict(_FORBIDDEN), dict(_PARENT), dict(_OWNER), dict(_UNIT),
                   _v("題が無い・空白だけ・81 字以上／目標値が負・上限を超える／期が暦に無い日・終わりが始まりより前／変換なのに割合が無い／候補に無い値／知らない欄（strict）"), dict(_DOWN)],
    "updateGoal": _WR + [dict(_STALE), dict(_PARENT), dict(_UNIT), dict(_ALLOC),
                         _c("E-GOAL-011", "目標 1 本の見せる相手を、層で決めた範囲より広くする", "何も変えない"),
                         _v("version が無い／題が空白だけ・81 字以上／変換なのに割合が無い／候補に無い値／知らない欄（strict）／" + _ID), dict(_DOWN)],
    "recordGoalActual": _WR + [_v("日が無い・暦に無い・今日より先／値が数でない・上限を超える／メモが 401 字以上／知らない欄（strict）／" + _ID), dict(_DOWN)],
    "removeGoalActual": _WR + [_v(_ID), dict(_DOWN)],
    "createGoalUnit": [dict(_FORBIDDEN), _c("E-GOAL-008", "同じ名前か記号の単位がもう在る", "単位を増やさない"),
                       _v("名前が空・21 字以上／小数の桁が 0〜6 でない／知らない欄（strict）"), dict(_DOWN)],
    "answerGoalAllocation": _WR + [_c("E-GOAL-006", "その目標は合意を待っていない（もう答えた・配られていない）", "何も変えない"),
                                   _v("answer が agree・decline でない／知らない欄（strict）／" + _ID), dict(_DOWN)],
    "requestGoalNote": [dict(_FORBIDDEN), dict(_GONE), dict(_NOPC), dict(_BUSY), _v("kind が候補に無い／goal_id の要る案に無い・要らない案に在る／知らない欄（strict）"), dict(_DOWN)],
    "submitGoalAiResult": [
        {"status": 401, "code": "UNAUTHENTICATED", "body": {"error": "unauthenticated", "code": "UNAUTHENTICATED"}, "errors": [],
         "trigger": "PC の印が無い・形の違う印・失効した PC の印・人のセッション",
         "ears_form": "UNWANTED: IF PC の印が無いか失効しているなら、Kaname は 401 を返し、何も書かない"},
        {**_GONE, "trigger": "仕事が無い・この PC が受け取った物でない・目標の仕事でない・動いていない（在るかを漏らさない）",
         "ears_form": "UNWANTED: IF この PC が受け取った動いている目標の仕事でないなら、Kaname は 404 を返し、何も書かない"},
        {**_v("result と failed の両方・どちらも無い／result の形が仕事の種類の決まりに合わない／failed が空か 401 字以上／知らない欄／" + _ID),
         "ears_form": "UNWANTED: IF 返した答えが決まりに合わないなら、Kaname は 422 と欄ごとの理由を返し、仕事も案も変えない"},
        dict(_DOWN)],
    "allocateGoal": _WR + [dict(_STALE), dict(_OWNER), _v("rows が空・501 行以上／1 行の形・値・重なり／alloc_version が無い／知らない欄（strict）／" + _ID), dict(_DOWN)],
    "setGoalLayerRule": [dict(_FORBIDDEN), {**_GONE, "trigger": "その鍵のグループ・層が無い・別の会社の物"}, dict(_STALE),
                         _v("key・version が無い／候補に無い値／その鍵に無い欄／知らない欄（strict）"), dict(_DOWN)],
    "reviseGoal": _WR + [dict(_STALE), dict(_UNIT), dict(_ALLOC), _c("E-GOAL-012", "数も期間も単位も前の版と同じ", "版を増やさない"),
                         _v("version が無い／目標値が負・上限を超える／期が暦に無い日・終わりが始まりより前／知らない欄（strict）／" + _ID), dict(_DOWN)],
    "applyGoalCascade": _WR + [dict(_STALE), dict(_OWNER), _v("version が無い／知らない欄（strict）／" + _ID), dict(_DOWN)],
    "endGoal": _WR + [dict(_STALE), dict(_ALLOC), _v("version が無い／知らない欄（strict）／" + _ID), dict(_DOWN)],
    "moveGoalLinks": [dict(_FORBIDDEN), dict(_GONE), _c("E-GOAL-013", "この目標に結んでいないチケット・見えないチケット・付け替え先に選べない目標が 1 つでも在る", "1 件も動かさない"),
                      _v("items が空・501 行以上／1 行の形・重なり／知らない欄（strict）／" + _ID), dict(_DOWN)],
}
