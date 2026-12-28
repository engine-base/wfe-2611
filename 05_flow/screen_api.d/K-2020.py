# K-2020 会社モデル（/company-model・行為 A45）の口 2 つ。
#   getCompanyModel：会社の定義の今（目標・台帳の形・組織・決まり・記憶）と版の履歴・テンプレを読む。管理者だけ（口の中で確かめる）。見えるグループで絞らず会社の全部を数える
#   saveCompanyModelTemplate：いまの定義の写しをテンプレとして残す。体は受けない。同じ版は 1 行だけ（2 回目は同じ行を返す）。証跡 company_model.template_save
#   2026-12-28 の決めで D-127.3（会社モデルは後のフェーズ）と、凍結の表（D-128.127・D-152.20）のうちこの口が読む物を改めた
SCREEN_API = {
    "company-model": [
        ("GET", "/company-model", "A45", "tenants", "getCompanyModel",
         ["goals", "goal_versions", "goal_allocations", "units", "ledger_definitions", "ledger_stages", "ledger_records",
          "layers", "members", "tenant_memberships", "clones", "knowledge_pages", "scopes", "memories", "memory_proposals"]),
        ("POST", "/company-model/templates", "A45", "tenants", "saveCompanyModelTemplate", ["audit_events"]),
    ],
}

PERMS = {
    "getCompanyModel": ("read", "管理者だけ（口の中で確かめる。ほかの役は 403）。会社の全部を数える", False),
    "saveCompanyModelTemplate": ("write", "管理者だけ（口の中で確かめる）", False),
}

RESPONSES = {
    "getCompanyModel": ("CompanyModel", {"workspace": "object", "version": "object", "layers": "array", "parts": "object",
                                         "changed": "object", "versions": "array", "templates": "array"}),
    "saveCompanyModelTemplate": ("CompanyModelTemplate", {"id": "uuid", "name": "string", "source": "string",
                                                          "is_base": "boolean", "version_no": "integer", "saved_at": "string"}),
}

SUCCESS_STATUS = {"getCompanyModel": 200, "saveCompanyModelTemplate": 200}

RATES = {
    "getCompanyModel": "60/min/user",
    "saveCompanyModelTemplate": "30/min/user",
}

_FORBIDDEN = {"status": 403, "code": "FORBIDDEN", "body": {"error": "forbidden", "code": "FORBIDDEN"}, "errors": []}
_DOWN = {"status": 503, "code": "E-PAGE-003", "body": {"error": "unavailable", "code": "E-PAGE-003"}, "errors": ["E-PAGE-003"]}

ERRORS_4XX = {
    "getCompanyModel": [
        {**_FORBIDDEN, "trigger": "管理者でない人（メンバー・マネージャー・閲覧のみ）が読む",
         "ears_form": "UNWANTED: IF 管理者でない人なら、Kaname は 403 を返し、会社の名前も数も返さない"},
        {**_DOWN, "trigger": "読む DB の関数（app.company_model_read）が使えない（読むだけの口・何も変わらない）",
         "ears_form": "UNWANTED: IF 会社モデルを読む処理で例外になったなら、Kaname は 503 と E-PAGE-003 を返し、作った数を返さない"},
    ],
    "saveCompanyModelTemplate": [
        {**_FORBIDDEN, "trigger": "管理者でない人（メンバー・マネージャー・閲覧のみ）が保存する",
         "ears_form": "UNWANTED: IF 管理者でない人なら、Kaname は 403 を返し、テンプレも証跡も足さない"},
        {**_DOWN, "trigger": "テンプレと証跡を書く DB の関数（app.company_model_template_save）が使えない・書けない（1 つの取引なので何も残らない）",
         "ears_form": "UNWANTED: IF 書けないなら、Kaname は 503 と E-PAGE-003 を返し、テンプレも証跡も前のまま残す"},
    ],
}
