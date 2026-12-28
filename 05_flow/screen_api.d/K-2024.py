# K-2024 会社の「AI の動かし方」（画面 /settings/llm・行為 A82・D-200.7）。口 6 本：
#   getLlmRoutes（動かす道・PC が閉じているときの道・会社の API キーの状態・今月の使用量と上限 を 1 回で読む）／
#   updateLlmRoutes（2 つの道を保存する）／ackLlmOverage（上限に届いた知らせを片づける）／
#   putLlmKey（会社の API キーを預ける・提供者に 1 回だけ確かめる）／revokeLlmKey（失効させる）／ackLlmKeyAlert（キーが無効の知らせを片づける）。
#   道と提供者の字・並びは台帳（llm_route_kinds・llm_providers）の行から出す。口の入力に enum を書かない（後から行を足せる）。
#   管理者かどうかは DB の関数の中で確かめる（42501 → 403）。書く 5 口は 1 つの取引で証跡も書く。
#   振る舞いの本体は apps/api/src/features/F10/llm-routes/ と 20261228202400_llm_routes_settings.sql
_READS = ["llm_routes", "llm_keys", "llm_route_kinds", "llm_providers", "usage_meters", "plans", "subscriptions", "ops_llm_limits", "members"]
_WRITES = _READS + ["audit_events"]

SCREEN_API = {
    "llm-routes": [
        ("GET", "/llm-routes", "A82", "llm_routes", "getLlmRoutes", list(_READS)),
        ("PUT", "/llm-routes", "A82", "llm_routes", "updateLlmRoutes", list(_WRITES)),
        ("POST", "/llm-routes/overage-ack", "A82", "llm_routes", "ackLlmOverage", list(_WRITES)),
        ("PUT", "/llm-routes/keys/:provider", "A82", "llm_keys", "putLlmKey", list(_WRITES)),
        ("DELETE", "/llm-routes/keys/:provider", "A82", "llm_keys", "revokeLlmKey", list(_WRITES)),
        ("POST", "/llm-routes/keys/:provider/alert-ack", "A82", "llm_keys", "ackLlmKeyAlert", list(_WRITES)),
    ],
}

PERMS = {
    "getLlmRoutes": ("write", "管理者だけ（口の中で DB の関数が確かめる。管理者でなければ 403）", False),
    "updateLlmRoutes": ("admin", "管理者だけ", False),
    "ackLlmOverage": ("admin", "管理者だけ", False),
    "putLlmKey": ("admin", "管理者だけ", False),
    "revokeLlmKey": ("admin", "管理者だけ", False),
    "ackLlmKeyAlert": ("admin", "管理者だけ", False),
}

INPUTS = {
    "updateLlmRoutes": ("LlmRoutesInput", {"default_route": "string", "offline_route": "string"}),
    "putLlmKey": ("LlmKeyInput", {"api_key": "string"}),
}
REQUIRED_INPUTS = {
    "updateLlmRoutes": ["default_route", "offline_route"],
    "putLlmKey": ["api_key"],
}
VALUE_RANGES = {
    "updateLlmRoutes": {
        "default_route": {"minLength": 1, "maxLength": 64},
        "offline_route": {"minLength": 1, "maxLength": 64},
    },
    "putLlmKey": {
        "api_key": {"minLength": 8, "maxLength": 512},
    },
}

# 6 口とも同じ形（鍵はちょうど 8 つ）：default_route・offline_route・routes（道の並び：key・label・note・selectable・reason・needs_allow・member_side）・
#   offline_routes・managed_allowed・keys（提供者ごと：state は valid／none／invalid・預けた人・預けた日・最終確認・知らせを片づけたか）・
#   usage（period_start・managed { tokens, limit }・byok の並び）・overage_acknowledged
_LLM_ROUTES = ("LlmRoutes", {"default_route": "string", "offline_route": "string", "routes": "array", "offline_routes": "array",
                             "managed_allowed": "boolean", "keys": "array", "usage": "object", "overage_acknowledged": "boolean"})
RESPONSES = {op: _LLM_ROUTES for op in ("getLlmRoutes", "updateLlmRoutes", "ackLlmOverage", "putLlmKey", "revokeLlmKey", "ackLlmKeyAlert")}

# 作る物を返さず、画面の今を返すので 6 口とも 200
SUCCESS_STATUS = {op: 200 for op in ("updateLlmRoutes", "ackLlmOverage", "putLlmKey", "revokeLlmKey", "ackLlmKeyAlert")}

RATES = {
    "getLlmRoutes": "120/min/user",
    "updateLlmRoutes": "30/min/user",
    "ackLlmOverage": "30/min/user",
    "revokeLlmKey": "30/min/user",
    "ackLlmKeyAlert": "30/min/user",
    "putLlmKey": "10/min/user",
}

_FORBIDDEN = {"status": 403, "code": "FORBIDDEN", "body": {"error": "forbidden", "code": "FORBIDDEN"},
              "trigger": "管理者でない・止めた人・先方の人（DB の関数が 42501 で断る）",
              "ears_form": "UNWANTED: IF 管理者でない人が呼んだなら、Kaname は 403 を返し、道もキーも証跡も変えない"}
_DOWN = {"status": 503, "code": "E-PAGE-003", "body": {"error": "unavailable", "code": "E-PAGE-003"}, "errors": ["E-PAGE-003"],
         "trigger": "道・キー・使用量を読み書きする DB が落ちた（1 つの取引なので何も残らない）",
         "ears_form": "UNWANTED: IF 道やキーを読み書きする DB が落ちたなら、Kaname は 503 と E-PAGE-003 を返し、何も残さない"}
_NO_PROVIDER = {"status": 404, "code": "NOT_FOUND", "body": {"error": "not_found", "code": "NOT_FOUND"},
                "trigger": "台帳に無い・使えなくした（enabled が false の）提供者",
                "ears_form": "UNWANTED: IF 台帳に無い提供者を指したなら、Kaname は 404 を返し、キーも証跡も変えない"}
ERRORS_4XX = {
    "getLlmRoutes": [dict(_FORBIDDEN), dict(_DOWN)],
    "updateLlmRoutes": [
        dict(_FORBIDDEN),
        {"status": 409, "code": "E-LLM-005", "body": {"error": "conflict", "code": "E-LLM-005"}, "errors": ["E-LLM-005"],
         "trigger": "運営の許可が要る道を、許可の無い会社が選んだ（default_route を先に見る。保存済みの値と同じでも断る）",
         "ears_form": "UNWANTED: IF 運営の許可が無い道を選んだなら、Kaname は 409 と E-LLM-005 を返し、行も証跡も変えない"},
        {"status": 422, "code": "VALIDATION_ERROR", "body": {"error": "validation_failed", "code": "VALIDATION_ERROR"},
         "trigger": "欄が無い・字でない・長さが 1〜64 の外・知らない欄（strict）・台帳に無い key・その使い方でない key・使えなくした key",
         "ears_form": "UNWANTED: IF 入力の形が決まりに合わないか、台帳に無い道を選んだなら、Kaname は 422 を返し、行も証跡も変えない"},
        dict(_DOWN),
    ],
    "ackLlmOverage": [
        dict(_FORBIDDEN),
        {"status": 409, "code": "E-LLM-006", "body": {"error": "conflict", "code": "E-LLM-006"}, "errors": ["E-LLM-006"],
         "trigger": "今月の運営マネージドの量が上限より小さい・上限が決まっていない",
         "ears_form": "UNWANTED: IF 今月の上限に届いていないなら、Kaname は 409 と E-LLM-006 を返し、行も証跡も変えない"},
        dict(_DOWN),
    ],
    "putLlmKey": [
        dict(_FORBIDDEN),
        dict(_NO_PROVIDER),
        {"status": 422, "code": "VALIDATION_ERROR", "body": {"error": "validation_failed", "code": "VALIDATION_ERROR"}, "errors": ["E-LLM-007"],
         "trigger": "api_key が無い・字でない・前後の空白を除いて長さ 8〜512 の外・知らない欄（strict）／提供者がキーを断った（E-LLM-007）",
         "ears_form": "UNWANTED: IF 入力の形が決まりに合わないか、提供者がキーを受け付けなかったなら、Kaname は 422 を返し、キーを預からない"},
        {"status": 502, "code": "E-LLM-008", "body": {"error": "bad_gateway", "code": "E-LLM-008"}, "errors": ["E-LLM-008", "E-SEC-001"],
         "trigger": "提供者に届かない・答えが 2xx でも 401・403 でもない・関門 C1 が宛先を止めた（E-LLM-008）／金庫に置けない（E-SEC-001）",
         "ears_form": "UNWANTED: IF 提供者に確かめられないか、金庫に置けないなら、Kaname は 502 を返し、キーを預からない"},
        {"status": 503, "code": "E-PAGE-003", "body": {"error": "unavailable", "code": "E-PAGE-003"}, "errors": ["E-PAGE-003", "E-SEC-002", "E-SEC-003"],
         "trigger": "DB が落ちた（E-PAGE-003）／staging・本番で消える保管先（E-SEC-002）／金庫が落ちている（E-SEC-003）",
         "ears_form": "UNWANTED: IF DB か金庫が使えないなら、Kaname は 503 と E-PAGE-003（金庫の時は E-SEC-002・E-SEC-003）を返し、キーを預からない"},
    ],
    "revokeLlmKey": [dict(_FORBIDDEN), dict(_NO_PROVIDER), dict(_DOWN)],
    "ackLlmKeyAlert": [
        dict(_FORBIDDEN),
        dict(_NO_PROVIDER),
        {"status": 409, "code": "E-LLM-009", "body": {"error": "conflict", "code": "E-LLM-009"}, "errors": ["E-LLM-009"],
         "trigger": "その提供者のキーが無効になっていない・キーが無い",
         "ears_form": "UNWANTED: IF その提供者のキーが無効になっていないなら、Kaname は 409 と E-LLM-009 を返し、行も証跡も変えない"},
        dict(_DOWN),
    ],
}
