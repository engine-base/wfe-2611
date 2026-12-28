# K-988 値段を変える案を作る・直す・回す口の契約の形の表に足す分（K-325 の断片）。
#   値の決まりと組み合わせは全部 VALUE_RANGES・INPUT_RULES に書いた（開いた案・同じ値段・状態は 409）。
#   名前（K-2029）は字数の上限を持つ欄なので、口の値域をここに写す
REQUIRED_INPUTS = {
    "createPlanProposal": {"existing_policy", "member_limit", "plan_key", "price_monthly", "reason"},   # screen_api.d/K-988.py の REQUIRED_INPUTS と同じ（統合の枝で写した）
}
NO_REQUIRED_INPUTS = {
    "submitPlanProposal": '体の欄は読まない（回すのは行の状態だけで決まる）',
    "updatePlanProposal": '欄はどれも任意で、少なくとも 1 つ・組み合わせの決まりは入力の形の allOf（INPUT_RULES）が断る',
}
PATH_PATTERNS = {}
_NAME = {"minLength": 1, "maxLength": 40, "pattern": "\\S"}   # screen_api.d/K-988.py の _RANGES の name と同じ
VALUE_RANGES = {
    "createPlanProposal": {"name": dict(_NAME)},
    "updatePlanProposal": {"name": dict(_NAME)},
}
UNEXPRESSIBLE_422 = {}
AGENT_ANSWERS = {}
