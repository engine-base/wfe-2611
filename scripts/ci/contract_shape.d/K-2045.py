# K-2045 2 段階認証で入れなくなった時の道の口 8 本の契約の形の表に足す分（K-325 の断片）。入力と答えの形は screen_api.d/K-2045.py のまま
_WORDS = {"minLength": 1, "maxLength": 500, "pattern": "\\S"}
REQUIRED_INPUTS = {
    "requestRecoveryHelp": {"pending"},   # apps/api/src/features/F1/recovery-help/index.ts の input（待ちの印が無いと 422）
    "checkOpsRecoveryCode": {"code"},
    "saveOpsRecoveryContact": {"contact_id", "method", "note"},
    "resetOpsTwoFactor": {"reason"},
    "refuseOpsRecovery": {"reason"},
    "updateOpsRecoverySettings": {"code_required", "contact_required"},
}
NO_REQUIRED_INPUTS = {
    "sendOpsRecoveryCode": "体は空（欄を持たない）。宛先は本人の登録のメールに決まっている",
}
PATH_PATTERNS = {}
VALUE_RANGES = {
    "requestRecoveryHelp": {"pending": {"pattern": "\\S"}, "note": {"maxLength": 1000}},
    "checkOpsRecoveryCode": {"code": {"pattern": "^[0-9]{8}$"}},
    "saveOpsRecoveryContact": {"method": {"enum": ["phone", "mail", "meet"]}, "note": dict(_WORDS)},
    "resetOpsTwoFactor": {"reason": dict(_WORDS)},
    "refuseOpsRecovery": {"reason": dict(_WORDS)},
}
UNEXPRESSIBLE_422 = {}
AGENT_ANSWERS = {}
