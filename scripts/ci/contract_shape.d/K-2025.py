# K-2025 運営：AI の動かし方と使用量の口 4 本の契約の形の表に足す分（K-325 の断片）。入力と答えの形は screen_api.d/K-2025.py のまま
REQUIRED_INPUTS = {
    "updateOpsLlmLimit": {'limit_man', 'expected_limit_man', 'reason'},   # screen_api.d/K-2025.py の REQUIRED_INPUTS と同じ
    "updateOpsLlmPermit": {'allowed'},   # screen_api.d/K-2025.py の REQUIRED_INPUTS と同じ
}
NO_REQUIRED_INPUTS = {}
PATH_PATTERNS = {}
VALUE_RANGES = {
    "updateOpsLlmLimit": {'limit_man': {'minimum': 1, 'maximum': 99999}, 'expected_limit_man': {'minimum': 1, 'maximum': 99999}, 'reason': {'minLength': 1, 'maxLength': 500, 'pattern': '\\S'}},   # screen_api.d/K-2025.py の VALUE_RANGES と同じ
}
UNEXPRESSIBLE_422 = {}
AGENT_ANSWERS = {}
