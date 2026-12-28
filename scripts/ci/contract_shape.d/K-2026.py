# K-2026 運営：開示資料の口 4 本の契約の形の表に足す分（K-325 の断片）。入力と答えの形は screen_api.d/K-2026.py のまま
REQUIRED_INPUTS = {
    "publishOpsDisclosure": {'content_hash'},   # screen_api.d/K-2026.py の REQUIRED_INPUTS と同じ
    "addOpsSubprocessor": {'name', 'purpose', 'region', 'data_kinds', 'effective_from'},   # screen_api.d/K-2026.py の REQUIRED_INPUTS と同じ
}
NO_REQUIRED_INPUTS = {
    "revertOpsDisclosure": '体は欄を持たない（戻す先は道の :id）',
}
PATH_PATTERNS = {}
VALUE_RANGES = {
    "publishOpsDisclosure": {'content_hash': {'pattern': '^[0-9a-f]{64}$'}},   # screen_api.d/K-2026.py の VALUE_RANGES と同じ
    "addOpsSubprocessor": {'name': {'minLength': 1, 'maxLength': 100}, 'purpose': {'minLength': 1, 'maxLength': 200}, 'region': {'minLength': 1, 'maxLength': 50}, 'data_kinds': {'items': {'type': 'string', 'minLength': 1, 'maxLength': 100}, 'minItems': 1, 'maxItems': 20}, 'effective_from': {'pattern': '^\\d{4}-\\d{2}-\\d{2}$'}},   # screen_api.d/K-2026.py の VALUE_RANGES と同じ
}
UNEXPRESSIBLE_422 = {}
AGENT_ANSWERS = {}
