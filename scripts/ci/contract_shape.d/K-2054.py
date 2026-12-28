# K-2054 仮説と施策・自分の目標・ふりかえりの口 13 本の契約の形の表に足す分（K-325 の断片）。入力と答えの形は screen_api.d/K-2054.py のまま
REQUIRED_INPUTS = {
    "createHypothesis": {"goal_id", "title"},
    "updateHypothesis": {"version"},
    "setHypothesisStatus": {"version", "action"},
    "recordHypothesisResult": {"version", "verdict"},
    "createHypothesisMeasure": {"title"},
    "updateHypothesisMeasure": {"version"},
    "createMeasureTicket": {"title"},
    "requestReviewReading": {"key"},
    "setReviewShares": {"version", "items"},
}
NO_REQUIRED_INPUTS = {
    "requestHypothesisIdeas": "goal_id を書かなければ、見える目標の全部から案を出す",
}
PATH_PATTERNS: dict = {}
VALUE_RANGES = {'createHypothesis': {'title': {'maxLength': 200},
                      'need': {'maxLength': 200},
                      'reason': {'maxLength': 2000},
                      'metric': {'maxLength': 60},
                      'unit': {'maxLength': 20},
                      'baseline': {'minimum': -999999999999, 'maximum': 999999999999},
                      'target': {'minimum': -999999999999, 'maximum': 999999999999},
                      'judge_on': {'pattern': '^[0-9]{4}-[0-9]{2}-[0-9]{2}$'}},
 'updateHypothesis': {'version': {'minimum': 1},
                      'title': {'maxLength': 200},
                      'need': {'maxLength': 200},
                      'reason': {'maxLength': 2000},
                      'metric': {'maxLength': 60},
                      'unit': {'maxLength': 20},
                      'baseline': {'minimum': -999999999999, 'maximum': 999999999999},
                      'target': {'minimum': -999999999999, 'maximum': 999999999999},
                      'judge_on': {'pattern': '^[0-9]{4}-[0-9]{2}-[0-9]{2}$'},
                      'learned': {'maxLength': 2000}},
 'setHypothesisStatus': {'version': {'minimum': 1}, 'action': {'enum': ['adopt', 'drop', 'reopen']}},
 'recordHypothesisResult': {'version': {'minimum': 1},
                            'verdict': {'enum': ['worked', 'failed', 'unknown']},
                            'value': {'minimum': -999999999999, 'maximum': 999999999999},
                            'confidence': {'enum': ['low', 'middle', 'high']},
                            'sample_size': {'minimum': 0, 'maximum': 1000000000},
                            'note': {'maxLength': 2000},
                            'next_judge_on': {'pattern': '^[0-9]{4}-[0-9]{2}-[0-9]{2}$'}},
 'createHypothesisMeasure': {'title': {'maxLength': 200},
                             'budget_yen': {'minimum': 0, 'maximum': 999999999999},
                             'cost_yen': {'minimum': 0, 'maximum': 999999999999},
                             'starts_on': {'pattern': '^[0-9]{4}-[0-9]{2}-[0-9]{2}$'},
                             'ends_on': {'pattern': '^[0-9]{4}-[0-9]{2}-[0-9]{2}$'},
                             'steps': {'maxItems': 20}},
 'updateHypothesisMeasure': {'version': {'minimum': 1},
                             'title': {'maxLength': 200},
                             'budget_yen': {'minimum': 0, 'maximum': 999999999999},
                             'cost_yen': {'minimum': 0, 'maximum': 999999999999},
                             'starts_on': {'pattern': '^[0-9]{4}-[0-9]{2}-[0-9]{2}$'},
                             'ends_on': {'pattern': '^[0-9]{4}-[0-9]{2}-[0-9]{2}$'}},
 'createMeasureTicket': {'title': {'maxLength': 200}, 'due_on': {'pattern': '^[0-9]{4}-[0-9]{2}-[0-9]{2}$'}},
 'requestReviewReading': {'key': {'minLength': 1, 'maxLength': 40}},
 'setReviewShares': {'version': {'minimum': 1}, 'items': {'minItems': 1, 'maxItems': 20}}}
UNEXPRESSIBLE_422 = {
    "createHypothesis": [
        "title が前後の空白を落とすと空・制御文字が在る（欄 title）",
        "日の欄が暦に無い日（その欄）",
        "goal_id の目標が無い・見えない・別の会社・終えた（E-HYP-006）",
        "担当が同じ会社の消えていない人か AI社員でない（E-HYP-007）",
        "measure が { title, owner_id?, budget_yen?, cost_yen?, starts_on?, ends_on?, steps? } の形でない（欄 measure.<鍵>）"
    ],
    "updateHypothesis": [
        "version のほかに変える欄が 1 つも無い（欄 version）",
        "title が前後の空白を落とすと空・制御文字が在る（欄 title）",
        "日の欄が暦に無い日（その欄）",
        "goal_id の目標が無い・見えない・別の会社・終えた（E-HYP-006）",
        "担当が同じ会社の消えていない人か AI社員でない（E-HYP-007）"
    ],
    "recordHypothesisResult": [
        "日の欄が暦に無い日（その欄）"
    ],
    "createHypothesisMeasure": [
        "title が前後の空白を落とすと空・制御文字が在る（欄 title）",
        "日の欄が暦に無い日（その欄）",
        "ends_on が starts_on より前（欄 ends_on）",
        "担当が同じ会社の消えていない人か AI社員でない（E-HYP-007）",
        "steps の 1 つが空・201 字以上（欄 steps）"
    ],
    "updateHypothesisMeasure": [
        "version のほかに変える欄が 1 つも無い（欄 version）",
        "title が前後の空白を落とすと空・制御文字が在る（欄 title）",
        "日の欄が暦に無い日（その欄）",
        "ends_on が starts_on より前（欄 ends_on）",
        "担当が同じ会社の消えていない人か AI社員でない（E-HYP-007）"
    ],
    "createMeasureTicket": [
        "title が前後の空白を落とすと空・制御文字が在る（欄 title）",
        "日の欄が暦に無い日（その欄）",
        "担当が同じ会社の消えていない人か AI社員でない（E-HYP-007）"
    ],
    "requestReviewReading": [
        "key がふりかえりの期間の鍵でない（欄 key）"
    ],
    "setReviewShares": [
        "items の 1 つが { key, manager, member, viewer } の形でない・同じ key が 2 回・無い key（欄 items）"
    ]
}
AGENT_ANSWERS: dict = {}
