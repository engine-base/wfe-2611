# K-2054 仮説と施策（/hypotheses・行為 A27）・自分の目標（/my-progress・A25・A49）・ふりかえり（/review・A26）の口 13 本（D-210・D-035・D-058・D-200.12）。
#   目標の木・実績を入れる・自主目標を足すは K-2053 の口（listGoals・recordGoalActual・createGoal）を使い、ここに 2 つ目を作らない。
#   見える・扱えるは DB の関数の中で確かめる（行に結ぶ決まり perm.row は付けない：会社の根の目標に付いた仮説をグループの長も読むため。
#   scripts/ci/row_rules.mjs の ROW_EXEMPT_FIELDS）。効き目・差・達成・繰り越しは DB が数え、口は数を受け取らない（受け取るのは測った値だけ）。
#   自分のAI に頼む口は、頼んだ人の PC に仕事を 1 つ積むだけ（結果の口は K-2053 の submitGoalAiResult）。
#   振る舞いの本体は apps/api/src/features/V2/hypotheses・review・my-progress と packages/db/migrations/20261229140000〜140100
_H = "hypotheses"
_M = "measures"
_W = ["audit_events"]

SCREEN_API = {
    "hypotheses": [
        ("GET", "/hypotheses", "A27", _H, "listHypotheses", ["goals", _M, "validations", "tickets", "members"]),
        ("POST", "/hypotheses", "A27", _H, "createHypothesis", ["goals", _M] + _W),
        ("PATCH", "/hypotheses/:id", "A27", _H, "updateHypothesis", ["goals", _M, "validations"] + _W),
        ("POST", "/hypotheses/:id/status", "A27", _H, "setHypothesisStatus", [_M, "tickets"] + _W),
        ("POST", "/hypotheses/:id/results", "A27", _H, "recordHypothesisResult", ["validations"] + _W),
        ("POST", "/hypotheses/:id/measures", "A27", _M, "createHypothesisMeasure", [_H] + _W),
        ("PATCH", "/measures/:id", "A27", _M, "updateHypothesisMeasure", [_H] + _W),
        ("POST", "/measures/:id/tickets", "A27", _M, "createMeasureTicket", [_H, "tickets"] + _W),
        ("POST", "/hypothesis-ideas", "A27", _H, "requestHypothesisIdeas", ["goals", "bridge_jobs"] + _W),
    ],
    "my-progress": [
        ("GET", "/my-progress", "A25", "goals", "getMyProgress", ["tickets", "ledger_records"]),
    ],
    "review": [
        ("GET", "/review", "A26", "goals", "getReview", [_H, "validations"]),
        ("POST", "/review/readings", "A26", "goals", "requestReviewReading", [_H, "validations", "bridge_jobs"] + _W),
        ("PUT", "/review/shares", "A26", "goals", "setReviewShares", list(_W)),
    ],
}

_LEAD = "管理者とグループの長（DB の関数が確かめる。担当者・閲覧のみ・依頼する人は 403。見えない目標に付いた仮説は 404）"
_EDIT = "その目標を直せる人か、その仮説の担当の本人（どちらも管理者かグループの長。DB の関数が確かめる）"
PERMS = {
    "listHypotheses": ("read", _LEAD, False),
    "createHypothesis": ("write", "管理者とグループの長。自分に見える目標にだけ足せる（DB の関数が確かめる）", False),
    "updateHypothesis": ("write", _EDIT, False),
    "setHypothesisStatus": ("write", _EDIT, False),
    "recordHypothesisResult": ("write", _EDIT, False),
    "createHypothesisMeasure": ("write", _EDIT, False),
    "updateHypothesisMeasure": ("write", _EDIT, False),
    "createMeasureTicket": ("write", _EDIT, False),
    "requestHypothesisIdeas": ("write", _LEAD, False),
    "getMyProgress": ("read", "会社のメンバー（閲覧のみ・依頼する人には、渡された案件だけを返す）", False),
    "getReview": ("read", "見せると決めた役の人（初めは管理者とグループの長。担当者は自分の分だけ。DB の関数が確かめる）", False),
    "requestReviewReading": ("write", "その期間のふりかえりを見られる人（書くのは本人の読みだけ）", False),
    "setReviewShares": ("write", "管理者だけ（DB の関数が確かめる）", False),
}

_BODY = {"need": "string?", "reason": "string?", "metric": "string?", "unit": "string?", "baseline": "number?", "target": "number?", "judge_on": "string?"}
_MEASURE = {"title": "string", "owner_id": "uuid?", "budget_yen": "integer?", "cost_yen": "integer?", "starts_on": "string?", "ends_on": "string?"}
INPUTS = {
    "createHypothesis": ("HypothesisCreateInput", {"goal_id": "uuid", "title": "string", **_BODY, "owner_id": "uuid?", "measure": "object?"}),
    "updateHypothesis": ("HypothesisUpdateInput", {"version": "integer", "goal_id": "uuid", "title": "string", **_BODY, "owner_id": "uuid", "learned": "string?"}),
    "setHypothesisStatus": ("HypothesisStatusInput", {"version": "integer", "action": "string"}),
    "recordHypothesisResult": ("HypothesisResultInput", {"version": "integer", "verdict": "string", "value": "number?", "confidence": "string?",
                                                         "sample_size": "integer?", "note": "string?", "next_judge_on": "string?"}),
    "createHypothesisMeasure": ("HypothesisMeasureCreateInput", {**_MEASURE, "steps": "string[]"}),
    "updateHypothesisMeasure": ("HypothesisMeasureUpdateInput", {"version": "integer", **{**_MEASURE, "owner_id": "uuid"}}),
    "createMeasureTicket": ("MeasureTicketInput", {"title": "string", "assignee_id": "uuid?", "due_on": "string?"}),
    "requestHypothesisIdeas": ("HypothesisIdeasInput", {"goal_id": "uuid?"}),
    "requestReviewReading": ("ReviewReadingInput", {"key": "string"}),
    "setReviewShares": ("ReviewSharesInput", {"version": "integer", "items": "array"}),
}
REQUIRED_INPUTS = {
    "createHypothesis": ["goal_id", "title"],
    "updateHypothesis": ["version"],
    "setHypothesisStatus": ["version", "action"],
    "recordHypothesisResult": ["version", "verdict"],
    "createHypothesisMeasure": ["title"],
    "updateHypothesisMeasure": ["version"],
    "createMeasureTicket": ["title"],
    "requestReviewReading": ["key"],
    "setReviewShares": ["version", "items"],
}
# 入力の守りの大きさ（会社が変える値ではない）
_DATE = "^[0-9]{4}-[0-9]{2}-[0-9]{2}$"
_YEN = {"minimum": 0, "maximum": 999999999999}
_NUM = {"minimum": -999999999999, "maximum": 999999999999}
_VER = {"minimum": 1}
_HYP = {"title": {"maxLength": 200}, "need": {"maxLength": 200}, "reason": {"maxLength": 2000}, "metric": {"maxLength": 60}, "unit": {"maxLength": 20},
        "baseline": _NUM, "target": _NUM, "judge_on": {"pattern": _DATE}}
_MS = {"title": {"maxLength": 200}, "budget_yen": _YEN, "cost_yen": _YEN, "starts_on": {"pattern": _DATE}, "ends_on": {"pattern": _DATE}}
VALUE_RANGES = {
    "createHypothesis": dict(_HYP),
    "updateHypothesis": {"version": _VER, **_HYP, "learned": {"maxLength": 2000}},
    "setHypothesisStatus": {"version": _VER, "action": {"enum": ["adopt", "drop", "reopen"]}},
    "recordHypothesisResult": {"version": _VER, "verdict": {"enum": ["worked", "failed", "unknown"]}, "value": _NUM, "confidence": {"enum": ["low", "middle", "high"]},
                               "sample_size": {"minimum": 0, "maximum": 1000000000}, "note": {"maxLength": 2000}, "next_judge_on": {"pattern": _DATE}},
    "createHypothesisMeasure": {**_MS, "steps": {"maxItems": 20}},
    "updateHypothesisMeasure": {"version": _VER, **_MS},
    "createMeasureTicket": {"title": {"maxLength": 200}, "due_on": {"pattern": _DATE}},
    "requestReviewReading": {"key": {"minLength": 1, "maxLength": 40}},
    "setReviewShares": {"version": _VER, "items": {"minItems": 1, "maxItems": 20}},
}
# 契約に書けない値の決まり（口の振る舞いのまま 422）。字は scripts/ci/contract_shape.d/K-2054.py と同じ
_T = "title が前後の空白を落とすと空・制御文字が在る（欄 title）"
_D = "日の欄が暦に無い日（その欄）"
_G = "goal_id の目標が無い・見えない・別の会社・終えた（E-HYP-006）"
_O = "担当が同じ会社の消えていない人か AI社員でない（E-HYP-007）"
_P = "ends_on が starts_on より前（欄 ends_on）"
UNEXPRESSIBLE_422 = {
    "createHypothesis": [_T, _D, _G, _O, "measure が { title, owner_id?, budget_yen?, cost_yen?, starts_on?, ends_on?, steps? } の形でない（欄 measure.<鍵>）"],
    "updateHypothesis": ["version のほかに変える欄が 1 つも無い（欄 version）", _T, _D, _G, _O],
    "recordHypothesisResult": [_D],
    "createHypothesisMeasure": [_T, _D, _P, _O, "steps の 1 つが空・201 字以上（欄 steps）"],
    "updateHypothesisMeasure": ["version のほかに変える欄が 1 つも無い（欄 version）", _T, _D, _P, _O],
    "createMeasureTicket": [_T, _D, _O],
    "requestReviewReading": ["key がふりかえりの期間の鍵でない（欄 key）"],
    "setReviewShares": ["items の 1 つが { key, manager, member, viewer } の形でない・同じ key が 2 回・無い key（欄 items）"],
}

# 仮説 1 件（鍵ちょうど 23）。measures の中に施策・その中にチケット、results の中に判定の記録
_HYPOTHESIS = ("Hypothesis", {
    "id": "uuid", "goal_id": "uuid", "need": "string?", "title": "string", "reason": "string?", "status": "string", "source": "string",
    "created_by": "object?", "created_at": "string", "owner": "object?", "mine": "boolean", "can_edit": "boolean", "version": "integer",
    "metric": "string?", "unit": "string?", "baseline": "number?", "target": "number?", "judge_on": "string?", "judged_at": "string?",
    "adopted_at": "string?", "learned": "string?", "results": "array", "measures": "array"})
_ASKED = {"state": "string"}
RESPONSES = {
    "listHypotheses": ("HypothesisBoard", {"today": "string", "goals": "array", "items": "array", "people": "array", "ideas": "array"}),
    "createHypothesis": _HYPOTHESIS,
    "updateHypothesis": _HYPOTHESIS,
    "setHypothesisStatus": _HYPOTHESIS,
    "recordHypothesisResult": _HYPOTHESIS,
    "createHypothesisMeasure": _HYPOTHESIS,
    "updateHypothesisMeasure": _HYPOTHESIS,
    "createMeasureTicket": _HYPOTHESIS,
    "requestHypothesisIdeas": ("HypothesisIdeasAsked", dict(_ASKED)),
    "getMyProgress": ("MyProgress", {"today": "string", "view": "string", "goals": "array", "tickets": "array", "shared": "array"}),
    "getReview": ("Review", {"today": "string", "periods": "array", "goals": "array", "lead": "boolean", "shares": "object?"}),
    "requestReviewReading": ("ReviewReadingAsked", dict(_ASKED)),
    "setReviewShares": ("ReviewShares", {"version": "integer", "items": "array"}),
}
META = {
    "setHypothesisStatus": {"made": "array"},
    "createMeasureTicket": {"made": "array"},
}
# GET だが 1 つの物を返す（一覧の limit・cursor を持たない）
QUERIES = {"listHypotheses": [], "getMyProgress": [], "getReview": []}

SUCCESS_STATUS = {
    "createHypothesis": 201, "updateHypothesis": 200, "setHypothesisStatus": 200, "recordHypothesisResult": 201, "createHypothesisMeasure": 201,
    "updateHypothesisMeasure": 200, "createMeasureTicket": 201, "requestHypothesisIdeas": 201, "requestReviewReading": 201, "setReviewShares": 200,
}
RATES = {
    "listHypotheses": "120/min/user", "createHypothesis": "60/min/user", "updateHypothesis": "60/min/user", "setHypothesisStatus": "60/min/user",
    "recordHypothesisResult": "60/min/user", "createHypothesisMeasure": "60/min/user", "updateHypothesisMeasure": "60/min/user",
    "createMeasureTicket": "60/min/user", "requestHypothesisIdeas": "10/min/user", "getMyProgress": "120/min/user", "getReview": "120/min/user",
    "requestReviewReading": "10/min/user", "setReviewShares": "30/min/user",
}


def _c(code, trigger, form):   # 409 の断り
    return {"status": 409, "code": code, "body": {"error": "conflict", "code": code}, "errors": [code], "trigger": trigger, "ears_form": form}


def _v(codes, trigger):   # 422 の断り（番号つきの物は errors に並べる）
    return {"status": 422, "code": "VALIDATION_ERROR", "body": {"error": "validation_failed", "details": []}, "errors": list(codes),
            "trigger": trigger, "ears_form": "UNWANTED: IF 入力の形が決まりに合わないなら、Kaname は 422 と欄ごとの理由を返し、何も変えない"}


_FORBIDDEN = {"status": 403, "code": "FORBIDDEN", "body": {"error": "forbidden", "code": "FORBIDDEN"}, "errors": [],
              "trigger": "その操作ができない役（担当者・閲覧のみ・依頼する人）・仮説は見えるが直せない",
              "ears_form": "UNWANTED: IF その操作ができない人なら、Kaname は 403 を返し、何も変えない"}
_GONE = {"status": 404, "code": "NOT_FOUND", "body": {"error": "not_found", "code": "NOT_FOUND"}, "errors": [],
         "trigger": "仮説・施策・目標が無い・見えない・別の会社の物・消した（在るかを漏らさない）",
         "ears_form": "UNWANTED: IF 指した物が無いか見えないなら、Kaname は 404 を返し、在るかを漏らさず何も変えない"}
_DOWN = {"status": 503, "code": "E-PAGE-003", "body": {"error": "dependency", "code": "E-PAGE-003"}, "errors": ["E-PAGE-003"],
         "trigger": "読み書きする DB の関数が使えない・書けない（1 つの取引なので何も残らない）",
         "ears_form": "UNWANTED: IF 読み書きできないなら、Kaname は 503 と E-PAGE-003 を返し、何も残さない"}
_STALE = _c("E-HYP-001", "渡した version が今の version と違う（先にほかの人が変えた・同時に 2 本）",
            "UNWANTED: IF 渡した版が今の版と違うなら、Kaname は 409 と E-HYP-001 を返し、何も変えない")
_STATE = _c("E-HYP-002", "いまの状態ではできない操作（採った物をもう一度採る・やめた物に施策を足す・候補に判定を残す・採る前の施策にチケットを足す）",
            "UNWANTED: IF いまの状態ではできない操作なら、Kaname は 409 と E-HYP-002 を返し、何も変えない")
_NOPC = _c("E-HYP-003", "頼んだ人の PC がつながっていない",
           "UNWANTED: IF 頼んだ人の PC がつながっていないなら、Kaname は 409 と E-HYP-003 を返し、仕事を積まない")
_BUSY = _c("E-HYP-004", "同じ物を自分のAI がいま作っている",
           "UNWANTED: IF 同じ頼みを作っている途中なら、Kaname は 409 と E-HYP-004 を返し、仕事を積まない")
_NODATA = _c("E-HYP-005", "読む目標が 1 つも無い",
             "UNWANTED: IF 読む目標が 1 つも無いなら、Kaname は 409 と E-HYP-005 を返し、仕事を積まない")
_ID = "／:id が uuid でない／知らない欄（strict）"
ERRORS_4XX = {
    "listHypotheses": [dict(_FORBIDDEN), dict(_DOWN)],
    "createHypothesis": [dict(_FORBIDDEN), _v(["E-HYP-006", "E-HYP-007"], "title が無い・空・201 字以上／使えない目標（E-HYP-006）／担当にできない人（E-HYP-007）／日・数の形／measure の形／知らない欄（strict）"), dict(_DOWN)],
    "updateHypothesis": [dict(_FORBIDDEN), dict(_GONE), dict(_STALE), _v(["E-HYP-006", "E-HYP-007"], "version が無い・変える欄が無い／使えない目標（E-HYP-006）／担当にできない人（E-HYP-007）／日・数の形" + _ID), dict(_DOWN)],
    "setHypothesisStatus": [dict(_FORBIDDEN), dict(_GONE), dict(_STALE), dict(_STATE), _v([], "action が adopt・drop・reopen でない・version が無い" + _ID), dict(_DOWN)],
    "recordHypothesisResult": [dict(_FORBIDDEN), dict(_GONE), dict(_STALE), dict(_STATE), _v([], "verdict が worked・failed・unknown でない・version が無い／数・日の形" + _ID), dict(_DOWN)],
    "createHypothesisMeasure": [dict(_FORBIDDEN), dict(_GONE), dict(_STATE), _v(["E-HYP-007"], "title が無い・空／金額が負・小数／終わりが始まりより前／担当にできない人（E-HYP-007）" + _ID), dict(_DOWN)],
    "updateHypothesisMeasure": [dict(_FORBIDDEN), dict(_GONE), dict(_STALE), _v(["E-HYP-007"], "version が無い・変える欄が無い／金額が負・小数／終わりが始まりより前／担当にできない人（E-HYP-007）" + _ID), dict(_DOWN)],
    "createMeasureTicket": [dict(_FORBIDDEN), dict(_GONE), dict(_STATE), _v(["E-HYP-007"], "title が無い・空・201 字以上／担当にできない人（E-HYP-007）／日の形" + _ID), dict(_DOWN)],
    "requestHypothesisIdeas": [dict(_FORBIDDEN), dict(_GONE), dict(_NOPC), dict(_BUSY), dict(_NODATA), _v([], "goal_id が uuid でない・知らない欄（strict）"), dict(_DOWN)],
    "getMyProgress": [dict(_FORBIDDEN), dict(_DOWN)],
    "getReview": [dict(_FORBIDDEN), dict(_DOWN)],
    "requestReviewReading": [dict(_FORBIDDEN), dict(_NOPC), dict(_BUSY), dict(_NODATA), _v([], "key が無い・期間の鍵でない・知らない欄（strict）"), dict(_DOWN)],
    "setReviewShares": [dict(_FORBIDDEN), dict(_STALE), _v([], "version・items が無い／items の 1 つの形・同じ key が 2 回・無い key／知らない欄（strict）"), dict(_DOWN)],
}

# hypotheses.goal_id は表では null を許す（段階 1 の骨格の列）が、足す関数 app.hypothesis_create も案を置く引き金も目標を必ず入れる
_GOAL_ALWAYS = "仮説は必ず 1 つの目標に付く（app.hypothesis_create と案の引き金が目標の無い行を作らない・K-2054）"
NOT_NULL_ANSWERS = {f"{op}.goal_id": _GOAL_ALWAYS for op in ("createHypothesis", "updateHypothesis", "setHypothesisStatus", "recordHypothesisResult")}
