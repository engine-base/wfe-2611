# K-2033 運営：運営の記録（画面 /ops/audit・D-042・D-074.4・D-075.6・D-200.16）。口 1 本：
#   listOpsAudit（全部のワークスペースをまたいで、運営の記録・セキュリティの出来事・運営の人 を読む・運営の人なら誰でも）。
#   part（log・security）で 1 つの区画だけ・cursor は part と組・limit は 1〜100（既定 50）。
#   振る舞いの本体は apps/api/src/features/F12/ops-audit/read.ts と 20261228220000_ops_audit_read.sql
SCREEN_API = {
    "ops-audit": [
        ("GET", "/ops/audit", "A65", "ops_audit_events", "listOpsAudit", ["security_events", "notifications", "ops_members"]),
    ],
}

PERMS = {
    "listOpsAudit": ("ops:any", "運営の人なら誰でも読む。問い合わせの題は「問い合わせ」を持つ人にだけ出す（K-2033）", False),
}

QUERIES = {"listOpsAudit": ["part"]}
QUERY_RANGES = {"listOpsAudit": {"part": {"enum": ["log", "security"]}}}
LIST_DETAILS = {
    "listOpsAudit": {"limit_max": 100, "sort": False,
                     "desc": "取得（ops_audit_events・security_events・ops_members）— 全部のワークスペースをまたぐ運営の記録を新しい順に読む（区画ごとに 50 件ずつ）", "meta": "{}"},
}

# logs の 1 件：id・at・actor_name（null は自動）・workspace_id（null は全部のワークスペース）・workspace_name・workspace_open・action・action_label・
#   target_label・reason・from_man・to_man。security の 1 件：id・at・kind・label・workspace_id・workspace_name・workspace_open・person_name・handled・
#   state（waiting・done）。people の 1 件：member_id・name・caps・is_self。読まなかった区画は空の並び
RESPONSES = {
    "listOpsAudit": ("OpsAudit", {"logs": "array", "logs_total": "integer", "logs_next": "string?",
                                  "security": "array", "security_waiting": "integer", "security_next": "string?", "people": "array"}),
}
PAGE_RESULT_OPS = {"listOpsAudit": "答えの data は並びでなく 3 つの区画の 1 つの形（続きの印は logs_next・security_next・K-2033）"}

# 運営の読む口と同じ 60/min/user
RATES = {"listOpsAudit": "60/min/user"}
