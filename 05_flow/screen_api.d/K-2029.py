# K-2029 プランのおすすめを付け替える口（recommendOpsPlan・関門 C2・D-128.72・D-200）
#   印は運営の会社のプランに 1 つだけ（付けると前の物から外れる）。値段と中身は変わらない。運営の記録 plan.recommend を 1 行。
#   もうおすすめのプランなら 200 で何も書かない。答えは K-987 のプランの 1 行（PlanOps）。
#   上限の行・知らせる %・名前・人数の上限なしは、今ある口の形を広げた（K-987.py・K-988.py・K-990.py・K-1935.py）。
#   振る舞いの本体は apps/api/src/features/F12/ops/plans/recommend.ts と DB の関数 app.ops_plan_recommend（20261228102900_ops_plan_shape.sql）
SCREEN_API = {
    "ops-plans": [
        ("POST", "/ops/plans/:plan_key/recommend", "A133", "plans", "recommendOpsPlan", ["ops_audit_events"]),
    ],
}

PERMS = {
    "recommendOpsPlan": ("ops:plan_decide", "値段を決めるを持つ運営の人。おすすめは 1 つだけ（付けると前の物から外れる）", False),
}

PATH_PATTERNS = {
    "recommendOpsPlan": {"plan_key": "^[a-z][a-z0-9_]{0,39}$"},
}

RESPONSES = {
    "recommendOpsPlan": "PlanOps",
}
SUCCESS_STATUS = {"recommendOpsPlan": 200}
RATES = {"recommendOpsPlan": "60/min/user"}

ERRORS_4XX = {
    "recommendOpsPlan": [
        {"status": 404, "code": "NOT_FOUND", "body": {"error": "not_found", "code": "NOT_FOUND"}, "errors": [],
         "trigger": "無い鍵・消したプラン・まだ決めていない新しいプラン。欄も details も付けない",
         "ears_form": "UNWANTED: IF 無いプランかまだ決めていない新しいプランを指したなら、Kaname は 404 を返し、印も記録も変えない"},
    ],
}
