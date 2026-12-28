# K-2025 運営：AI の動かし方と使用量（画面 /ops/llm・D-083.5・D-083.6・D-200）。運営の口 4 本：
#   getOpsLlm（許可の表・使用量・費用を 1 回で読む・運営の人なら誰でも・直せるかは can_edit）／
#   getOpsLlmLimit（1 社の上限の今の値・プランの値・変更の履歴 20 件）／
#   updateOpsLlmLimit（上限を会社ごとに変える・プランの値に戻す＝limit_man: null・理由・本人確認の取り直し・読んだ時の値で取り合いを止める）／
#   updateOpsLlmPermit（運営マネージドを許可する・止める）。
#   持ち方：プランの値は plan_versions.quotas の鍵 llm_managed（万トークン）。会社ごとの値は表 ops_llm_limits（1 社 1 行・決めた時のプランに付く）。
#   数は固定しない（プランの値は運営がプランの画面で決め、会社ごとの値はこの口で決める）。
#   振る舞いの本体は apps/api/src/features/F12/ops-llm/ と 20261228120000_ops_llm_limits.sql
SCREEN_API = {
    "ops-llm": [
        ("GET", "/ops/llm", "A85", "llm_routes", "getOpsLlm",
         ["usage_meters", "plans", "plan_versions", "subscriptions", "tenants", "ops_llm_limits", "audit_events"]),
        ("GET", "/ops/workspaces/:id/llm_limit", "A85", "ops_llm_limits", "getOpsLlmLimit", ["plans", "plan_versions", "ops_audit_events"]),
        ("PUT", "/ops/workspaces/:id/llm_limit", "A85", "ops_llm_limits", "updateOpsLlmLimit", ["ops_audit_events", "audit_events"]),
        ("PUT", "/ops/workspaces/:id/llm_permit", "A85", "llm_routes", "updateOpsLlmPermit", ["ops_audit_events", "audit_events"]),
    ],
}

PERMS = {
    "getOpsLlm": ("ops:any", "運営の人なら誰でも読む（見るだけの人の頁も出す）。直せるか（can_edit）はお金を持つか（K-2025）", False),
    "getOpsLlmLimit": ("ops:any", "運営の人なら誰でも読む。直せるか（can_edit）はお金を持つか", False),
    "updateOpsLlmLimit": ("ops:money", "お金を持つ運営の人が 1 人で決める。会社の AI が止まる境が変わるので本人確認を取り直す（D-083.5・D-205.4）", True),
    "updateOpsLlmPermit": ("ops:money", "お金を持つ運営の人。許可する・止めるは運営の記録に残る（D-083.5）", False),
}

# 体は strict（知らない欄は 422）。limit_man は鍵が必須で null を受ける（null＝プランの値に戻す）。expected_limit_man は小窓を開いた時に読んだ今の値
INPUTS = {
    "updateOpsLlmLimit": ("OpsLlmLimitInput", {"limit_man": "integer?", "expected_limit_man": "integer", "reason": "string"}),
    "updateOpsLlmPermit": ("OpsLlmPermitInput", {"allowed": "boolean"}),
}

REQUIRED_INPUTS = {
    "updateOpsLlmLimit": ["limit_man", "expected_limit_man", "reason"],
    "updateOpsLlmPermit": ["allowed"],
}

VALUE_RANGES = {
    "updateOpsLlmLimit": {
        "limit_man": {"minimum": 1, "maximum": 99999},
        "expected_limit_man": {"minimum": 1, "maximum": 99999},
        # 空白だけの理由は断る（前後の空白は DB の関数が落として残す）
        "reason": {"minLength": 1, "maxLength": 500, "pattern": "\\S"},
    },
}

SUCCESS_STATUS = {"updateOpsLlmLimit": 200, "updateOpsLlmPermit": 200}

# getOpsLlm：month は今月（日本時間の "YYYY-MM"）。plan_limits は { plan_key, name, limit_man }（今の版に上限を持つプランだけ・値段の安い順）。
#   companies は 16 欄 { tenant_id, name, plan_key, plan_name, route, route_closed, provider, status, allowed_on, used_man, reached, plan_limit_man,
#   limit_man, custom, warn_percent, told_by }。providers は { provider, companies, used_man, cost_yen }（今月の使用の行が在る提供者だけ）
#   会社の今月の量は、会社の側（K-2024）と同じ DB の関数 app.llm_managed_tokens（llm.managed.<提供者>.tokens の和）。上限に届くと止まる（従量は無い・K-2051）
# getOpsLlmLimit・updateOpsLlmLimit：history は { id, at, actor_name, from_man, to_man, reset, reason }（新しい順・20 件まで）
_LIMIT = {"tenant_id": "uuid", "name": "string", "plan_key": "string?", "plan_name": "string?", "plan_limit_man": "integer?",
          "limit_man": "integer?", "custom": "boolean", "can_edit": "boolean", "history": "array"}
RESPONSES = {
    "getOpsLlm": ("OpsLlm", {"month": "string", "can_edit": "boolean", "plan_limits": "array", "companies": "array", "providers": "array"}),
    "getOpsLlmLimit": ("OpsLlmLimit", dict(_LIMIT)),
    "updateOpsLlmLimit": ("OpsLlmLimit", dict(_LIMIT)),
    "updateOpsLlmPermit": ("OpsLlmPermit", {"tenant_id": "uuid", "status": "string", "allowed_on": "string?"}),
}

# 読む口は 60/min/user（運営の一覧の口と同じ・K-985・K-987）。変える口は PUT の既定のまま
RATES = {
    "getOpsLlm": "60/min/user",
    "getOpsLlmLimit": "60/min/user",
}

_NOT_FOUND = {"status": 404, "code": "NOT_FOUND", "body": {"error": "not_found", "code": "NOT_FOUND"}, "errors": [],
              "trigger": "指した会社が無い・見えない（無い id・運営の会社・作りかけ・消した会社）か、運営の DB の関数が行が無いこと（P0002）を知らせた。欄・details は付けない",
              "ears_form": "UNWANTED: IF 指した会社が無いか見えないなら、Kaname は 404 を返し、何も変えない"}

ERRORS_4XX = {
    "getOpsLlm": [dict(_NOT_FOUND)],
    "getOpsLlmLimit": [dict(_NOT_FOUND)],
    "updateOpsLlmLimit": [
        {"status": 409, "code": "E-OPS-027", "body": {"error": "conflict", "code": "E-OPS-027"}, "errors": ["E-OPS-027"],
         "trigger": "小窓を開いた時に読んだ今の値（expected_limit_man）が今の値と違い、送った値も今と違う＝ほかの運営の人が先に変えた。"
                    "detail は { by_name, at }（先に変えた人の名前と時刻）。欄・details は付けない",
         "ears_form": "UNWANTED: IF 送られた今の値が DB の今の値と違い新しい値も違うなら、Kaname は 409 と E-OPS-027 と先に変えた人の名前と時刻を返し、上限も記録も書かない"},
        {"status": 409, "code": "E-OPS-028", "body": {"error": "conflict", "code": "E-OPS-028"}, "errors": ["E-OPS-028"],
         "trigger": "その会社の今のプランに、AI の使用量の上限（quotas の鍵 llm_managed）が決まっていない。欄・details は付けない",
         "ears_form": "UNWANTED: IF 会社のプランに AI の使用量の上限が決まっていないなら、Kaname は 409 と E-OPS-028 を返し、上限も記録も書かない"},
        dict(_NOT_FOUND),
    ],
    "updateOpsLlmPermit": [dict(_NOT_FOUND)],
}
