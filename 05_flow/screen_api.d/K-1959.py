# K-1959 PC と使った量の設定を変える（updateMyUsage・PATCH /me/usage・Kaname の中のチケット DEV-87）
#   notify_at_percent：使った量がこの割合を超えたら知らせる（1〜100 の整数。null＝知らせない。初めは 80）
#   primary_device_id：いつも使う PC（自分のアカウントの PC の id。null＝選ばない）
#   どちらか 1 つ以上を送る。送らない欄は変えない。口の行・権限の行・getMyUsage と listMyDevices の答えの直しは screen_api.py と K-1510.py（今ある鍵の値）
INPUTS = {
    "updateMyUsage": ("MyUsageSettingsInput", {"notify_at_percent": "integer?", "primary_device_id": "uuid?"}),
}

RESPONSES = {
    "updateMyUsage": ("MyUsageSettings", {"notify_at_percent": "integer?", "primary_device_id": "uuid?"}),
}

VALUE_RANGES = {
    "updateMyUsage": {"notify_at_percent": {"minimum": 1, "maximum": 100}},
}

INPUT_RULES = {
    "updateMyUsage": {"anyOf": [{"required": ["notify_at_percent"]}, {"required": ["primary_device_id"]}]},
}

ERRORS_4XX = {
    "updateMyUsage": [
        {"status": 404, "code": "NOT_FOUND", "body": {"error": "not_found", "code": "NOT_FOUND"},
         "trigger": "primary_device_id が自分のアカウントの PC でない（他の人の PC・外した PC・無い PC）",
         "ears_form": "UNWANTED: IF 選んだ PC が自分のアカウントの PC でないなら、Kaname は 404 と NOT_FOUND を返し、知らせる割合もいつも使う PC も変えない"},
        {"status": 422, "code": "VALIDATION_ERROR", "body": {"error": "validation_failed", "code": "VALIDATION_ERROR"},
         "trigger": "空の体・notify_at_percent が 1〜100 の整数でも null でもない・primary_device_id が uuid の形でない・知らない欄（strict）",
         "ears_form": "UNWANTED: IF 入力が決まりに合わないなら、Kaname は 422 を返し、設定を変えない"},
        {"status": 503, "code": "E-PAGE-003", "body": {"error": "unavailable", "code": "E-PAGE-003"}, "errors": ["E-PAGE-003"],
         "trigger": "DB が落ちた",
         "ears_form": "UNWANTED: IF 設定を書く処理で例外になったなら、Kaname は 503 と E-PAGE-003 を返し、設定を変えない"},
    ],
}
