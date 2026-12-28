# K-1959 PC と使った量の設定を変える（updateMyUsage）の契約の形の表に足す分（K-325 の断片）
REQUIRED_INPUTS = {}
NO_REQUIRED_INPUTS = {
    "updateMyUsage": "notify_at_percent・primary_device_id のどちらか 1 つ以上（入力の形の anyOf・INPUT_RULES）。片方だけなら 422 にしない",
}
PATH_PATTERNS = {}
VALUE_RANGES = {
    "updateMyUsage": {"notify_at_percent": {"minimum": 1, "maximum": 100}},
}
UNEXPRESSIBLE_422 = {}
AGENT_ANSWERS = {}
