# K-2024 会社の「AI の動かし方」の口 6 本の契約の形の表に足す分（K-325 の断片）。入力と答えの形は screen_api.d/K-2024.py のまま
REQUIRED_INPUTS = {
    "updateLlmRoutes": {"default_route", "offline_route"},   # screen_api.d/K-2024.py の REQUIRED_INPUTS と同じ
    "putLlmKey": {"api_key"},
}
NO_REQUIRED_INPUTS = {
    "ackLlmOverage": "体を取らない",
    "ackLlmKeyAlert": "体を取らない",
}
PATH_PATTERNS = {}
VALUE_RANGES = {
    "updateLlmRoutes": {
        "default_route": {"minLength": 1, "maxLength": 64},   # screen_api.d/K-2024.py の VALUE_RANGES と同じ
        "offline_route": {"minLength": 1, "maxLength": 64},
    },
    "putLlmKey": {
        "api_key": {"minLength": 8, "maxLength": 512},
    },
}
UNEXPRESSIBLE_422: dict = {}
AGENT_ANSWERS = {}
