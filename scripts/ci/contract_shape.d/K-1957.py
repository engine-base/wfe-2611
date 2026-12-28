# K-1957 印を出す日数を変える（updateWorkspaceSignals）の契約の形の表に足す分（K-325 の断片）
REQUIRED_INPUTS = {}
NO_REQUIRED_INPUTS = {
    "updateWorkspaceSignals": "3 つの日数のどれか 1 つ以上（入力の形の anyOf・INPUT_RULES）。1 つだけなら 422 にしない",
}
PATH_PATTERNS = {}
# apps/api/src/features/F10/workspace/signals.ts（1〜90 の整数）
VALUE_RANGES = {
    "updateWorkspaceSignals": {
        "due_soon_days": {"minimum": 1, "maximum": 90},
        "stuck_hold_days": {"minimum": 1, "maximum": 90},
        "stuck_reply_days": {"minimum": 1, "maximum": 90},
    },
}
UNEXPRESSIBLE_422 = {}
AGENT_ANSWERS = {}
