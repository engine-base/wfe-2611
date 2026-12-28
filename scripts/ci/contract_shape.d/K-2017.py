# K-2017 タスク（今日の分）の口 9 本の契約の形の表に足す分（K-325 の断片）。入力と答えの形は screen_api.d/K-2017.py のまま
REQUIRED_INPUTS = {
    "commitMyTaskDay": {"date", "ticket_ids"},
    "closeMyTaskDay": {"date"},
    "requestMyTaskNote": {"date", "kind"},
}
NO_REQUIRED_INPUTS = {
    "reportTaskNote": "note か failed のちょうど 1 つ（形全体の決まり oneOf で書く）",
    "updateTalkDigestItem": "変える欄を 1 つ以上（形全体の決まり anyOf で書く）",
    "setTicketTaskMark": "変える欄を 1 つ以上（形全体の決まり anyOf で書く）",
}
PATH_PATTERNS = {}
_DATE = "^[0-9]{4}-[0-9]{2}-[0-9]{2}$"
VALUE_RANGES = {
    "commitMyTaskDay": {"date": {"pattern": _DATE}, "ticket_ids": {"maxItems": 50}, "capacity_minutes": {"minimum": 0, "maximum": 1440}},
    "closeMyTaskDay": {"date": {"pattern": _DATE}, "moves": {"maxItems": 50}},
    "requestMyTaskNote": {"date": {"pattern": _DATE}, "kind": {"enum": ["letter", "candidates", "evening", "digest"]}},
    "reportTaskNote": {"failed": {"minLength": 1, "maxLength": 400}},
    "updateTalkDigestItem": {"state": {"enum": ["kept", "removed", "sent"]}, "title": {"minLength": 1, "maxLength": 120}, "note": {"maxLength": 300}},
    "setTicketTaskMark": {"next_move": {"maxLength": 200}, "goal_state": {"enum": ["goal", "own", "none"]}},
}
UNEXPRESSIBLE_422 = {
    "commitMyTaskDay": [
        "date が暦に無い日・今日の 31 日前より前・30 日より先（欄 date）",
        "ticket_ids に同じ id が 2 回在る（欄 ticket_ids）"
    ],
    "closeMyTaskDay": [
        "date が暦に無い日・今日の 31 日前より前・30 日より先（欄 date）",
        "moves の 1 行が { ticket_id, to } の形でない・to が tomorrow・drop でない・同じ ticket_id が 2 回（欄 moves.<n>）"
    ],
    "requestMyTaskNote": [
        "date が暦に無い日・今日の 31 日前より前・30 日より先（欄 date）"
    ],
    "reportTaskNote": [
        "note の形がその案の種類の決まりに合わない（申し送り：lead・text・asides／候補：ticket_ids・text・suggest_ticket_id・suggest_label／夕方：lead・text・moves／まとめ：conversations・decisions・items）（欄 note）"
    ],
    "updateTalkDigestItem": [
        "title が前後の空白を落とすと空（欄 title）"
    ],
    "setTicketTaskMark": [
        "goal_state が goal なのに goal_id が無い・goal_state が goal でないのに goal_id を付けた（欄 goal_id）"
    ]
}
AGENT_ANSWERS = {}
