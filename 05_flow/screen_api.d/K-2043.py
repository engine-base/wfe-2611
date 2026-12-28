# K-2043 支払い方法（画面 billing-setup・行為 A05・D-206）とカードの引き落とし（画面 ops-billing・行為 A72）。口 4 本：
#   startCardSetup（カードの登録を始める）／saveCard（確定する）／removeCard（請求書払いに変える）／chargeOpsCardInvoices（運営が引き落としを始める）。
#   支払い方法の今は getBilling の答えの payment（method・card・problem・transfer_due・charge_day・card_ready・publishable_key）に入る。
#   カード番号・金額は入力に無い（番号は画面の中の欄から決済の会社へ直に・金額は DB の請求書の額）。
#   決済の会社からの知らせの受け口 POST /api/webhooks/payment は契約の口の外（apps/api/src/webhooks/payment.ts・署名で確かめる）。
#   振る舞いの本体は apps/api/src/features/F12/billing/card.ts・ops/card-charges.ts と 20261229110000_payment_methods_both.sql
SCREEN_API = {
    "billing-setup": [
        ("POST", "/workspace/payment-method/card-setup", "A05", "payment_methods", "startCardSetup", []),
        ("PUT", "/workspace/payment-method/card", "A05", "payment_methods", "saveCard", ["invoices", "audit_events"]),
        ("DELETE", "/workspace/payment-method/card", "A05", "payment_methods", "removeCard", ["invoices", "audit_events"]),
    ],
    "ops-billing": [
        ("POST", "/ops/invoices/card-charges", "A72", "invoices", "chargeOpsCardInvoices", ["payment_methods", "ops_audit_events", "audit_events"]),
    ],
}

PERMS = {
    "startCardSetup": ("admin", "プランと支払いの権限のある人", False),
    "saveCard": ("admin", "同上。本人確認を取り直す（払う方法が変わる）", True),
    "removeCard": ("admin", "同上。本人確認を取り直す（払う方法が変わる）", True),
    "chargeOpsCardInvoices": ("ops:money", "お金を持つ運営の人。顧客のカードから引き落とすので本人確認を取り直す", True),
}

INPUTS = {
    # 体は空の形（欄を持たない）。会社はログインの人の会社・額は DB の請求書で決まる
    "startCardSetup": ("CardSetupInput", {}),
    "chargeOpsCardInvoices": ("CardChargesInput", {}),
    # setup_ref は決済の会社の登録の番号（Kaname の行の id でないので uuid でない・名前も _id にしない）
    "saveCard": ("CardSaveInput", {"setup_ref": "string"}),
}
REQUIRED_INPUTS = {
    "saveCard": ["setup_ref"],
}
VALUE_RANGES = {
    "saveCard": {"setup_ref": {"minLength": 1, "maxLength": 255, "pattern": "^[A-Za-z0-9_]+$"}},
}

# 支払い方法の今（7 欄）。method は card・invoice／card は { brand, last4, expires_on }／problem は { count, amount_total, month, deadline }
_PAYMENT = {"method": "string", "card": "object?", "problem": "object?", "transfer_due": "boolean", "charge_day": "integer?",
            "card_ready": "boolean", "publishable_key": "string?"}
RESPONSES = {
    # client_secret は画面の中のカードの欄だけが使う 1 回きりの字
    "startCardSetup": ("CardSetup", {"client_secret": "string", "setup_ref": "string"}),
    # charged・charge_failed は、引き落とせていなかった請求書を新しいカードでやり直した数（頼めた・通らなかった）
    "saveCard": ("CardSaved", {"payment": "object", "charged": "integer", "charge_failed": "integer"}),
    "removeCard": ("PaymentMethodNow", dict(_PAYMENT)),
    # started＝始めた数・failed＝始められず待ちに戻した数・left＝まだ待っている数
    "chargeOpsCardInvoices": ("CardCharges", {"started": "integer", "failed": "integer", "left": "integer"}),
}
SUCCESS_STATUS = {"saveCard": 200, "chargeOpsCardInvoices": 200}
RATES = {"startCardSetup": "10/min/user", "saveCard": "10/min/user", "removeCard": "10/min/user", "chargeOpsCardInvoices": "20/min/user"}

_FORBIDDEN = {"status": 403, "code": "FORBIDDEN", "body": {"error": "forbidden", "code": "FORBIDDEN"},
              "trigger": "「プランと支払い」の権限が無い",
              "ears_form": "UNWANTED: IF プランと支払いの権限の無い人が呼んだなら、Kaname は 403 を返し、支払い方法を変えない"}
_STEP_UP = {"status": 403, "code": "STEP_UP_REQUIRED", "body": {"error": "step_up_required", "code": "STEP_UP_REQUIRED"},
            "trigger": "本人確認の取り直しが直前の決まった時間の内に無い",
            "ears_form": "UNWANTED: IF 本人確認の取り直しが無いなら、Kaname は 403 と STEP_UP_REQUIRED を返し、何も変えない"}
_DOWN = {"status": 503, "code": "E-PAGE-003", "body": {"error": "unavailable", "code": "E-PAGE-003"}, "errors": ["E-PAGE-003"],
         "trigger": "支払い方法・請求書を読み書きする DB が落ちた",
         "ears_form": "UNWANTED: IF 支払い方法を読み書きする DB が落ちたなら、Kaname は 503 と E-PAGE-003 を返す"}
_PROVIDER = {"status": 502, "code": "E-PAY-006", "body": {"error": "external", "code": "E-PAY-006"}, "errors": ["E-PAY-006"],
             "trigger": "決済の会社につながらない・頼みを断られた",
             "ears_form": "UNWANTED: IF 決済の会社につながらないなら、Kaname は 502 と E-PAY-006 を返し、Kaname の支払い方法を変えない"}
_NOT_READY = {"status": 409, "code": "E-PAY-007", "body": {"error": "conflict", "code": "E-PAY-007"}, "errors": ["E-PAY-007"],
              "trigger": "カード払いの設定がまだ無い環境",
              "ears_form": "UNWANTED: IF カード払いの設定が無い環境なら、Kaname は 409 と E-PAY-007 を返し、何も変えない"}

ERRORS_4XX = {
    "startCardSetup": [dict(_FORBIDDEN), dict(_NOT_READY), dict(_PROVIDER), dict(_DOWN)],
    "saveCard": [
        dict(_FORBIDDEN), dict(_STEP_UP),
        {"status": 402, "code": "E-PAY-001", "body": {"error": "payment", "code": "E-PAY-001"}, "errors": ["E-PAY-001", "E-PAY-002"],
         "trigger": "カード会社が承認しなかった（E-PAY-001）・本人確認が終わっていない登録（E-PAY-002）",
         "ears_form": "UNWANTED: IF カードが使えないか本人確認が終わっていないなら、Kaname は 402 と E-PAY-001／E-PAY-002 を返し、支払い方法を変えない"},
        {"status": 404, "code": "E-PAGE-001", "body": {"error": "not_found", "code": "E-PAGE-001"}, "errors": ["E-PAGE-001"],
         "trigger": "登録の番号が無い・この会社が始めた登録でない（在るかを漏らさない）",
         "ears_form": "UNWANTED: IF この会社が始めた登録でないなら、Kaname は 404 と E-PAGE-001 を返し、支払い方法を変えない"},
        dict(_NOT_READY),
        {"status": 422, "code": "VALIDATION_ERROR", "body": {"error": "validation_failed", "code": "VALIDATION_ERROR"},
         "trigger": "setup_ref が無い・形が違う・知らない欄（strict。カード番号や金額を付けても受けない）",
         "ears_form": "UNWANTED: IF 入力の形が決まりに合わないなら、Kaname は 422 を返し、支払い方法を変えない"},
        dict(_PROVIDER), dict(_DOWN),
    ],
    "removeCard": [
        dict(_FORBIDDEN), dict(_STEP_UP),
        {"status": 409, "code": "E-PAY-008", "body": {"error": "conflict", "code": "E-PAY-008"}, "errors": ["E-PAY-007", "E-PAY-008"],
         "trigger": "引き落としが進んでいる・払われた知らせがまだ届いていない（E-PAY-008）・カードの会社なのに設定が無い環境（E-PAY-007）",
         "ears_form": "UNWANTED: IF 引き落としが進んでいるなら、Kaname は 409 と E-PAY-008 を返し、支払い方法を変えない"},
        dict(_PROVIDER), dict(_DOWN),
    ],
    "chargeOpsCardInvoices": [
        dict(_STEP_UP),
        {"status": 404, "code": "NOT_FOUND", "body": {"error": "not_found", "code": "NOT_FOUND"}, "errors": [],
         "trigger": "運営の DB の関数が、設定の行が無いこと（P0002）を知らせた（共通の読み替え ops/db.ts の opsErrorReply）",
         "ears_form": "UNWANTED: IF 引き落としの設定の行が無いなら、Kaname は 404 を返し、引き落としを始めない"},
        dict(_NOT_READY), dict(_DOWN),
    ],
}
