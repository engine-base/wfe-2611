# K-2018 台帳の形の口 6 本の契約の形の表に足す分（K-325 の断片）。入力と答えの形は screen_api.d/K-2018.py のまま
REQUIRED_INPUTS = {
    "createLedgerDef": {"name"},   # screen_api.d/K-2018.py の REQUIRED_INPUTS と同じ
    "updateLedgerDef": {"version", "stages", "fields"},
    "reportLedgerFill": {"values"},
}
NO_REQUIRED_INPUTS = {
    "askLedgerDefManager": "体は {}（欄を取らない）",
}
PATH_PATTERNS = {}
# 入口の守りの天井（上限は表 ledger_limits の行。超えると 409 E-LDG-003）
VALUE_RANGES = {
    "createLedgerDef": {"name": {"maxLength": 200}, "stages": {"maxItems": 200}, "fields": {"maxItems": 200}, "summary": {"maxItems": 50}},
    "updateLedgerDef": {"name": {"maxLength": 200}, "stages": {"maxItems": 200}, "fields": {"maxItems": 200}, "summary": {"maxItems": 50}},
    "reportLedgerFill": {"values": {"maxItems": 200}},
}
UNEXPRESSIBLE_422: dict = {}
AGENT_ANSWERS = {}
