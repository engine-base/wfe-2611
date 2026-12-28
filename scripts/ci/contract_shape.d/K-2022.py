# K-2022 チケットのくり返しと使うスキルの口 5 本の契約の形の表に足す分（K-325 の断片）。入力と答えの形は screen_api.d/K-2022.py のまま
REQUIRED_INPUTS = {
    "setTicketRepeat": {"on", "version"},   # screen_api.d/K-2022.py の REQUIRED_INPUTS と同じ
    "pauseTicketRepeat": {"paused", "version"},
    "setTicketSkill": {"skill_id"},
}
NO_REQUIRED_INPUTS = {}
PATH_PATTERNS = {}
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
        "from_on": {"pattern": _DATE},
        "until_on": {"pattern": _DATE},
        "holiday": {"enum": ["run", "prev", "next", "skip"]},
    },
    "pauseTicketRepeat": {"version": {"minimum": 0}},
}
UNEXPRESSIBLE_422 = {
    "setTicketRepeat": [
        "on が true で unit・time・from_on・holiday のどれかが無い（その欄）",
        "unit が weekly で weekdays が無いか空・同じ曜日が 2 回（欄 weekdays）",
        "unit が monthly で month_day が無い（欄 month_day）",
        "unit が interval で interval_n か interval_unit が無い・interval_unit が week で interval_n が 53 以上（その欄）",
        "from_on・until_on が暦に無い日・until_on が from_on より前（その欄）",
    ],
}
AGENT_ANSWERS = {}
