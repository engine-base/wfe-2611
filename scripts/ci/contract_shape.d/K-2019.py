# K-2019 台帳と台帳の 1 件の口 16 本の契約の形の表に足す分（K-325 の断片）。入力と答えの形は screen_api.d/K-2019.py のまま
REQUIRED_INPUTS = {
    "createLedgerRecord": {"ledger_id", "title"},
    "updateLedgerRecord": {"version"},
    "moveLedgerRecordStage": {"version", "stage_id"},
    "importLedgerRecords": {"ledger_id", "rows"},
    "requestLedgerImportDraft": {"ledger_id", "file_name", "columns", "rows"},
    "requestLedgerAdvice": {"ledger_id"},
    "resolveLedgerAdvice": {"action"},
    "linkLedgerRecordTicket": {"ticket_id", "kind"},
    "setLedgerRecordShares": {"shares"},
    "setLedgerStageDispatch": {"items"},
}
NO_REQUIRED_INPUTS = {
    "submitLedgerAiResult": "result か failed のちょうど 1 つ（形全体の決まり oneOf で書く）",
}
PATH_PATTERNS = {}
VALUE_RANGES = {"createLedgerRecord": {"title": {"maxLength": 200},
                        "amount": {"minimum": 0, "maximum": 999999999999},
                        "occurred_on": {"pattern": "^[0-9]{4}-[0-9]{2}-[0-9]{2}$"},
                        "body": {"maxLength": 20000}},
 "updateLedgerRecord": {"version": {"minimum": 1},
                        "title": {"maxLength": 200},
                        "amount": {"minimum": 0, "maximum": 999999999999},
                        "occurred_on": {"pattern": "^[0-9]{4}-[0-9]{2}-[0-9]{2}$"},
                        "body": {"maxLength": 20000}},
 "moveLedgerRecordStage": {"version": {"minimum": 1},
                           "amount": {"minimum": 0, "maximum": 999999999999},
                           "occurred_on": {"pattern": "^[0-9]{4}-[0-9]{2}-[0-9]{2}$"},
                           "dispatch_ids": {"maxItems": 200}},
 "importLedgerRecords": {"rows": {"minItems": 1, "maxItems": 100000}},
 "requestLedgerImportDraft": {"file_name": {"minLength": 1, "maxLength": 200}, "columns": {"minItems": 1, "maxItems": 50}, "rows": {"minItems": 1, "maxItems": 100000}},
 "resolveLedgerAdvice": {"action": {"enum": ["deal", "self"]}},
 "linkLedgerRecordTicket": {"kind": {"enum": ["child", "related"]}},
 "setLedgerRecordShares": {"shares": {"maxItems": 200}},
 "setLedgerStageDispatch": {"items": {"maxItems": 50}},
 "submitLedgerAiResult": {"failed": {"minLength": 1, "maxLength": 400}}}
UNEXPRESSIBLE_422 = {
    "createLedgerRecord": [
        "title が前後の空白を落とすと空（E-REC-001）・制御文字が在る（E-REC-002）",
        "occurred_on が暦に無い日（欄 occurred_on）",
        "data の鍵がその台帳の項目の id でない・列に結ぶ項目（E-REC-003）・値が種類に合わない（E-REC-004）・JSON にして 16 KB を超える（欄 data）",
        "owner_id が同じ会社の消えていない人でない（E-REC-005）・stage_id がその台帳の消していない段階でない（E-REC-006）"
    ],
    "updateLedgerRecord": [
        "version のほかに変える欄が 1 つも無い（欄 version）・stage_id を渡す（欄 stage_id）",
        "title が前後の空白を落とすと空（E-REC-001）・制御文字が在る（E-REC-002）",
        "occurred_on が暦に無い日（欄 occurred_on）",
        "data の鍵がその台帳の項目の id でない・列に結ぶ項目（E-REC-003）・値が種類に合わない（E-REC-004）・JSON にして 16 KB を超える（欄 data）",
        "owner_id が同じ会社の消えていない人でない（E-REC-005）"
    ],
    "moveLedgerRecordStage": [
        "stage_id がその台帳の消していない段階でない（E-REC-006）",
        "dispatch_ids に動かす先の段階に無い配るものの id が在る（E-REC-051）",
        "occurred_on が暦に無い日（欄 occurred_on）"
    ],
    "importLedgerRecords": [
        "rows の数が表 ledger_limits の record_import_max を超える（欄 rows）",
        "rows の 1 行が { title, data? } の形でない・title が 201 字以上（欄 rows.<n>）",
        "rows の 1 行の title が空白だけ（E-REC-001・欄 rows.<n>.title）・制御文字が在る（E-REC-002）",
        "rows の 1 行の data の鍵・値が台帳の形に合わない（E-REC-003・E-REC-004・欄 rows.<n>.data.<鍵>）"
    ],
    "requestLedgerImportDraft": [
        "rows の数が表 ledger_limits の record_import_max を超える（欄 rows）",
        "columns・rows の値が字でない・1 つの値が 2001 字以上（欄 columns・rows）"
    ],
    "linkLedgerRecordTicket": [
        "ticket_id のチケットが無い・見えない・別の会社（E-REC-040）"
    ],
    "setLedgerRecordShares": [
        "shares の 1 行が { guest_group_id, field_ids } の形でない・同じグループが 2 回（欄 shares.<n>）",
        "guest_group_id の取引先のグループが無い・消した・別の会社（E-REC-050）",
        "field_ids がその台帳の項目の id でない・列に結ぶ項目（E-REC-003）"
    ],
    "setLedgerStageDispatch": [
        "items の 1 行が { id?, title, note?, assignee_id } の形でない・title が空か 201 字以上・note が 501 字以上（欄 items.<n>）",
        "assignee_id が同じ会社の消えていない人か AI社員でない（E-REC-005）"
    ],
    "submitLedgerAiResult": [
        "result の形が仕事の種類の決まりに合わない（下書き：found・rows・ai_note／案：record_id・text・ask・title・assignee_id）（欄 result.<鍵>）"
    ]
}
AGENT_ANSWERS = {}
