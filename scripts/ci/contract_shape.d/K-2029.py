# K-2029 プランのおすすめを付け替える口（recommendOpsPlan）の契約の形の表に足す分（K-325 の断片）。
#   体は読まない。道の plan_key の形の正本は 05_flow/screen_api.d/K-2029.py
REQUIRED_INPUTS = {}
NO_REQUIRED_INPUTS = {
    "recommendOpsPlan": '体の欄は読まない（付け替えるプランは道の plan_key だけで決まる）',
}
PATH_PATTERNS = {
    # apps/api/src/features/F12/ops/plans/recommend.ts（plan_key が鍵の形でなければ 422 欄 plan_key）
    ("recommendOpsPlan", "plan_key"): "^[a-z][a-z0-9_]{0,39}$",
}
VALUE_RANGES = {}
UNEXPRESSIBLE_422 = {}
AGENT_ANSWERS = {}
