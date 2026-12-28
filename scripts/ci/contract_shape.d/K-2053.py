# K-2053 目標・配分・改訂の口 18 本の契約の形の表に足す分（K-325 の断片）。入力と答えの形は screen_api.d/K-2053.py のまま
REQUIRED_INPUTS = {
    "createGoal": {"title"},
    "updateGoal": {"version"},
    "recordGoalActual": {"occurred_on", "value"},
    "createGoalUnit": {"label"},
    "answerGoalAllocation": {"answer"},
    "requestGoalNote": {"kind"},
    "allocateGoal": {"alloc_version", "rows"},
    "setGoalLayerRule": {"key", "version"},
    "reviseGoal": {"version"},
    "applyGoalCascade": {"version"},
    "endGoal": {"version"},
    "moveGoalLinks": {"items"},
}
NO_REQUIRED_INPUTS = {
    "submitGoalAiResult": "result か failed のちょうど 1 つ（形全体の決まり oneOf で書く）",
}
PATH_PATTERNS = {}
VALUE_RANGES = {
    "createGoal": {"owner_kind": {"enum": ["scope", "member", "ai"]}, "title": {"minLength": 1, "maxLength": 80}, "why": {"maxLength": 1000}, "target_value": {"minimum": 0, "maximum": 1000000000000000}, "unit": {"maxLength": 20}, "period_start": {"pattern": "^[0-9]{4}-[0-9]{2}-[0-9]{2}$"}, "period_end": {"pattern": "^[0-9]{4}-[0-9]{2}-[0-9]{2}$"}, "actual_from": {"enum": ["manual", "tickets"]}, "entry_mode": {"enum": ["add", "latest"]}, "rollup_kind": {"enum": ["sum", "avg", "convert", "none", None]}, "factor": {"minimum": 0, "maximum": 1000000000000000}, "note": {"maxLength": 200}},
    "updateGoal": {"version": {"minimum": 1}, "title": {"minLength": 1, "maxLength": 80}, "why": {"maxLength": 1000}, "actual_from": {"enum": ["manual", "tickets"]}, "entry_mode": {"enum": ["add", "latest"]}, "hand_mode": {"enum": ["agree", "direct", None]}, "show_to": {"enum": ["top", "managers", "group", "owner", "all", None]}, "rollup_kind": {"enum": ["sum", "avg", "convert", "none", None]}, "factor": {"minimum": 0, "maximum": 1000000000000000}, "note": {"maxLength": 200}},
    "recordGoalActual": {"occurred_on": {"pattern": "^[0-9]{4}-[0-9]{2}-[0-9]{2}$"}, "value": {"minimum": -1000000000000000, "maximum": 1000000000000000}, "note": {"maxLength": 400}},
    "createGoalUnit": {"label": {"minLength": 1, "maxLength": 20}, "symbol": {"maxLength": 20}, "decimals": {"minimum": 0, "maximum": 6}},
    "answerGoalAllocation": {"answer": {"enum": ["agree", "decline"]}},
    "requestGoalNote": {"kind": {"enum": ["goal_landing", "goal_cascade", "goal_settle"]}},
    "submitGoalAiResult": {"failed": {"minLength": 1, "maxLength": 400}},
    "allocateGoal": {"alloc_version": {"minimum": 0}, "rows": {"minItems": 1, "maxItems": 500}},
    "setGoalLayerRule": {"key": {"minLength": 1, "maxLength": 80}, "version": {"minimum": 0}, "show_to": {"enum": ["top", "managers", "group", "owner", "all"]}, "down": {"enum": ["all", "groups", "members", "ai", "none"]}, "side": {"enum": ["show", "hide"]}, "hand_mode": {"enum": ["agree", "direct"]}},
    "reviseGoal": {"version": {"minimum": 1}, "target_value": {"minimum": 0, "maximum": 1000000000000000}, "unit": {"maxLength": 20}, "period_start": {"pattern": "^[0-9]{4}-[0-9]{2}-[0-9]{2}$"}, "period_end": {"pattern": "^[0-9]{4}-[0-9]{2}-[0-9]{2}$"}, "reason": {"maxLength": 400}},
    "applyGoalCascade": {"version": {"minimum": 1}},
    "endGoal": {"version": {"minimum": 1}},
    "moveGoalLinks": {"items": {"minItems": 1, "maxItems": 500}},
}
UNEXPRESSIBLE_422 = {
    "createGoal": ["title が前後の空白を落とすと空（欄 title）", "period_start・period_end が暦に無い日・終わりが始まりより前（欄 period_start・period_end）", "factor が 0・rollup_kind が convert なのに factor が無い（欄 factor）"],
    "updateGoal": ["title が前後の空白を落とすと空（欄 title）", "factor が 0・rollup_kind が convert なのに factor が無い（欄 factor）"],
    "recordGoalActual": ["occurred_on が暦に無い日（欄 occurred_on）・今日より先の日（欄 value）"],
    "createGoalUnit": ["label が前後の空白を落とすと空（欄 label）"],
    "requestGoalNote": ["goal_landing に goal_id を付ける・ほかの 2 つに goal_id が無い（欄 goal_id）"],
    "submitGoalAiResult": ["result の形が仕事の種類の決まりに合わない（着地：text／逆算：text・rows／振り分け：text・items）（欄 result）"],
    "allocateGoal": ["rows の 1 行が { key, value } の形でない・key が scope・member・ai と id の形でない・value が負か上限を超える・同じ key が 2 回（欄 rows）"],
    "setGoalLayerRule": ["その鍵に無い欄を渡す（グループに hand_mode・個人と自分のAI に down と side・層に show_to）（欄 key）"],
    "reviseGoal": ["period_start・period_end が暦に無い日・終わりが始まりより前（欄 period_start・period_end）"],
    "moveGoalLinks": ["items の 1 行が { ticket_id, to, goal_id? } の形でない・to が retarget なのに goal_id が無い・同じチケットが 2 回（欄 items）"],
}
AGENT_ANSWERS = {}
