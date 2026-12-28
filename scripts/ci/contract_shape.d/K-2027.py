# K-2027 退会する口 3 本の契約の形の表に足す分（K-325 の断片）。入力と答えの形は screen_api.d/K-2027.py のまま。読む口・取り消す口は体を受けない
REQUIRED_INPUTS = {
    "requestWorkspaceClosure": {"confirm_name"},   # screen_api.d/K-2027.py の REQUIRED_INPUTS と同じ
}
NO_REQUIRED_INPUTS = {}
PATH_PATTERNS = {}
VALUE_RANGES = {
    "requestWorkspaceClosure": {
        "confirm_name": {"minLength": 1, "maxLength": 100},   # screen_api.d/K-2027.py の VALUE_RANGES と同じ
    },
}
UNEXPRESSIBLE_422: dict = {}   # 名前の打ち間違いは 422 でなく 409・E-WS-030
AGENT_ANSWERS = {}
