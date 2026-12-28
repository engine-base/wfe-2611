# K-2045 2 段階認証で入れなくなった時の道：運営に問い合わせる（ログインの前）→ 運営が受信箱で本人を確かめて外す。口 8 本。
#   会社の管理者に頼む口 requestAdminRecovery（K-305）は無くした（08_api/retired-endpoints.json）。外せるのは運営だけ。
#   運営の 5 本（番号を送る・番号を確かめる・会社への確かめ・外す・断る）は、どれも答えが同じ形（今の様子＋知らせのメールが送れなかったか）。
#   番号・鍵・リカバリーコードの中身は、入力の code のほかどこにも出ない。振る舞いの本体は
#   apps/api/src/features/F1/recovery-help/・apps/api/src/features/F12/ops-recovery/ と 20261229010000_two_factor_help.sql
SCREEN_API = {
    "login": [
        ("POST", "/auth/recovery/help", "A13", "inquiries", "requestRecoveryHelp", ["messages", "security_events"]),
    ],
    "ops-support": [
        ("POST", "/ops/inquiries/:id/recovery/code", "A70", "inquiries", "sendOpsRecoveryCode", ["ops_audit_events", "audit_events"]),
        ("POST", "/ops/inquiries/:id/recovery/code/check", "A70", "inquiries", "checkOpsRecoveryCode", ["ops_audit_events", "audit_events"]),
        ("PUT", "/ops/inquiries/:id/recovery/contact", "A70", "inquiries", "saveOpsRecoveryContact", ["members", "tenants", "ops_audit_events", "audit_events"]),
        ("POST", "/ops/inquiries/:id/recovery/reset", "A70", "inquiries", "resetOpsTwoFactor",
         ["sessions", "security_events", "notifications", "ops_audit_events", "audit_events"]),
        ("POST", "/ops/inquiries/:id/recovery/refuse", "A70", "inquiries", "refuseOpsRecovery", ["ops_audit_events", "audit_events"]),
        ("GET", "/ops/recovery_settings", "A70", "inquiries", "getOpsRecoverySettings", []),
        ("PUT", "/ops/recovery_settings", "A70", "inquiries", "updateOpsRecoverySettings", ["ops_audit_events"]),
    ],
}

PERMS = {
    "requestRecoveryHelp": ("public", "パスワードを通った直後の人だけ（その途中の印で・5 分）。問い合わせは本人の口座に結ばれ、運営の受信箱に届く", False),
    "sendOpsRecoveryCode": ("ops:inquiry", "問い合わせを持つ運営の人。担当がほかの人なら進められない。番号は本人の登録のメールにだけ届く", False),
    "checkOpsRecoveryCode": ("ops:inquiry", "同上。5 回違えたら番号は使えない", False),
    "saveOpsRecoveryContact": ("ops:inquiry", "同上。相手は登録済みの連絡先（会社の管理者・居なければ請求先）からだけ選べる", False),
    "resetOpsTwoFactor": ("ops:ops_people", "運営の人を持ち、問い合わせも持つ運営の人。要る確かめが全部そろった後だけ。本人確認を取り直す。自分の口座は外せない", True),
    "refuseOpsRecovery": ("ops:inquiry", "問い合わせを持つ運営の人。断った事も記録に残る", False),
    "getOpsRecoverySettings": ("ops:inquiry", "問い合わせを持つ運営の人", False),
    "updateOpsRecoverySettings": ("ops:ops_people", "運営の人を持ち、問い合わせも持つ運営の人。どちらも必須でなくす事はできない", False),
}

INPUTS = {
    "requestRecoveryHelp": ("RecoveryHelpInput", {"pending": "string", "note": "string"}),
    "sendOpsRecoveryCode": ("OpsRecoveryCodeSendInput", {}),
    "checkOpsRecoveryCode": ("OpsRecoveryCodeCheckInput", {"code": "string"}),
    "saveOpsRecoveryContact": ("OpsRecoveryContactInput", {"contact_id": "uuid", "method": "string", "note": "string"}),
    "resetOpsTwoFactor": ("OpsTwoFactorResetInput", {"reason": "string"}),
    "refuseOpsRecovery": ("OpsRecoveryRefuseInput", {"reason": "string"}),
    "updateOpsRecoverySettings": ("OpsRecoverySettingsInput", {"code_required": "boolean", "contact_required": "boolean"}),
}
REQUIRED_INPUTS = {
    "requestRecoveryHelp": ["pending"],
    "checkOpsRecoveryCode": ["code"],
    "saveOpsRecoveryContact": ["contact_id", "method", "note"],
    "resetOpsTwoFactor": ["reason"],
    "refuseOpsRecovery": ["reason"],
    "updateOpsRecoverySettings": ["code_required", "contact_required"],
}
_WORDS = {"minLength": 1, "maxLength": 500, "pattern": "\\S"}   # 空白だけは断る（前後の空白は DB の関数が落とす）
VALUE_RANGES = {
    "requestRecoveryHelp": {"pending": {"pattern": "\\S"}, "note": {"maxLength": 1000}},
    "checkOpsRecoveryCode": {"code": {"pattern": "^[0-9]{8}$"}},
    "saveOpsRecoveryContact": {"method": {"enum": ["phone", "mail", "meet"]}, "note": dict(_WORDS)},
    "resetOpsTwoFactor": {"reason": dict(_WORDS)},
    "refuseOpsRecovery": {"reason": dict(_WORDS)},
}
INPUT_RULES = {
    # 少なくとも 1 つは必須にする
    "updateOpsRecoverySettings": {"anyOf": [{"properties": {k: {"enum": [True]}}} for k in ("code_required", "contact_required")]},
}

SUCCESS_STATUS = {"checkOpsRecoveryCode": 200, "saveOpsRecoveryContact": 200, "resetOpsTwoFactor": 200, "refuseOpsRecovery": 200,
                  "updateOpsRecoverySettings": 200}

# person は { name, email, workspaces }・code は { required, state（none・sent・expired・locked・ok）, sent_at, checked_at, tries_left }・
#   contact は { required, candidates（{ id, kind（admin・billing）, name, email } の並び）, done（{ kind, name, method, note, at, by_name } か null） }・
#   closed は { at, by_name, reason } か null。state は open・reset・refused。getOpsInquiry の two_factor_help は mail_failed の無い同じ形
_HELP = {"state": "string", "requested_at": "string", "person": "object", "can_reset": "boolean", "can_settings": "boolean", "code": "object",
         "contact": "object", "ready": "boolean", "closed": "object?", "mail_failed": "boolean"}
_SETTINGS = ("OpsRecoverySettings", {"code_required": "boolean", "contact_required": "boolean"})
RESPONSES = {
    "requestRecoveryHelp": ("RecoveryHelpReceived", {"received": "boolean"}),
    **{op: ("OpsRecovery", dict(_HELP)) for op in ("sendOpsRecoveryCode", "checkOpsRecoveryCode", "saveOpsRecoveryContact", "resetOpsTwoFactor", "refuseOpsRecovery")},
    "getOpsRecoverySettings": _SETTINGS,
    "updateOpsRecoverySettings": _SETTINGS,
}

RATES = {"sendOpsRecoveryCode": "10/min/user", "checkOpsRecoveryCode": "20/min/user"}


def _r(status, code, trigger, ears, error):
    return {"status": status, "code": code, "body": {"error": error, "code": code}, "errors": [code] if code.startswith("E-") else [],
            "trigger": trigger, "ears_form": "UNWANTED: IF " + ears}


_NF = _r(404, "NOT_FOUND", "問い合わせが無い・消した・2 段階認証の頼みでない（欄も details も付けない）",
         "問い合わせが無いか 2 段階認証の頼みでないなら、Kaname は 404 を返し、何も変えない", "not_found")
_TAKEN = _r(409, "E-OPS-005", "ほかの運営の人が担当している", "ほかの人が担当なら、Kaname は 409 と E-OPS-005 を返し、何も変えない", "conflict")
_CLOSED = _r(409, "E-OPS-032", "頼みがもう済んでいる（外した・断った）・その確かめはもう済んでいる・選んだ連絡先が今の登録に無い",
             "頼みや確かめがもう済んでいるか、選んだ連絡先が今の登録に無いなら、Kaname は 409 と E-OPS-032 を返し、何も変えない", "conflict")
_SLOW = _r(429, "RATE_LIMITED", "番号を送ってから 1 分たっていない・24 時間に 5 通を超えた（retry_after_sec を付ける）",
           "番号を送りすぎたなら、Kaname は 429 と待つ秒数を返し、番号を送らず前の番号をそのままにする", "rate_limited")
_DOWN = _r(503, "E-PAGE-003", "番号のメールを送れない・DB が落ちた（取引ごと戻す）",
           "番号のメールを送れないなら、Kaname は 503 と E-PAGE-003 を返し、送ったと記録しない", "unavailable")

ERRORS_4XX = {
    "requestRecoveryHelp": [
        _r(401, "E-AUTH-013", "待ちの印が切れた（5 分）・でたらめ", "待ちの印が切れているかでたらめなら、Kaname は 401 を返し、問い合わせを作らない", "auth"),
        _r(403, "E-AUTH-007", "入れる会社が 1 つも無い（抜けた・止められた・会社が消えた）",
           "本人に入れる会社が無いなら、Kaname はログインと同じ 403 と E-AUTH-007 を返し、問い合わせを作らない", "auth"),
        {**_SLOW, "trigger": "同じ口座から 24 時間に 5 通を超えて書いた（retry_after_sec を付ける）",
         "ears_form": "UNWANTED: IF 同じ口座から 24 時間に 5 通を超えて書いたなら、Kaname は 429 と待つ秒数を返し、何も足さない"},
        _r(500, "E-PAGE-003", "問い合わせを書く DB が落ちた・使えない", "問い合わせを書く DB が落ちたなら、Kaname は 500 と E-PAGE-003 を返し、何も送らない", "internal"),
    ],
    "sendOpsRecoveryCode": [_NF, _TAKEN, _CLOSED, _SLOW, _DOWN],
    "checkOpsRecoveryCode": [
        _NF, _TAKEN,
        _r(409, "E-OPS-030", "番号を送っていない・24 時間を過ぎた・5 回違えた・送った後に登録のメールが変わった",
           "番号が使えないなら、Kaname は 409 と E-OPS-030 を返し、合っていても通さない", "conflict"),
        _CLOSED,
        _r(422, "E-OPS-029", "番号が違う", "番号が違うなら、Kaname は 422 と E-OPS-029 を返し、残りの回数を 1 つ減らして記録する", "validation"),
    ],
    "saveOpsRecoveryContact": [_NF, _TAKEN, _CLOSED],
    "resetOpsTwoFactor": [
        _NF,
        _r(409, "E-OPS-031", "要る確かめがそろっていない", "要る確かめがそろっていないなら、Kaname は 409 と E-OPS-031 を返し、2 段階認証もログインもそのままにする", "conflict"),
        _CLOSED,
    ],
    "refuseOpsRecovery": [_NF, _TAKEN, _CLOSED],
}
