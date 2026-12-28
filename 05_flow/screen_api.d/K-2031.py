# K-2031 アプリの端末と通知の許可の状態（listMyAppDevices・putMyAppDevice・askMyAppDevicePermission）の契約の宣言
#   振る舞いの本体は apps/api/src/features/F3/app-setup/（DB の関数 app.app_devices・app.app_device_put・app.app_device_ask）。
#   端末はアカウント（ログインの人）の物（D-128.156）。道の :id の行は入口では読まない（scripts/ci/row_rules.mjs の ROW_EXEMPT_FIELDS）。
#   知らせの設定の口（プッシュ・出来事 9 つ）は K-837.py、会話の一覧の口（talk_kind・thread）は K-757.py の今ある行を直した。
#   会話の一覧の問い合わせ kinds の値域だけ、ここに足す（QUERIES の名前は本体 screen_api.py の今ある行）
_UUID = "^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$"

SCREEN_API = {
    "account": [
        ("GET", "/me/app-devices", "A83", "push_devices", "listMyAppDevices", []),
        ("PUT", "/me/app-devices/:install_id", "A83", "push_devices", "putMyAppDevice", []),
        ("POST", "/me/app-devices/:id/ask", "A83", "push_devices", "askMyAppDevicePermission", []),
    ],
}

# 入力は口ごとの専用の形（知らない欄は 422・strict）。たずねるは体を受けない
INPUTS = {
    "putMyAppDevice": ("AppDeviceInput", {"platform": "string", "device_label": "string", "permission": "string", "app_version": "string?", "asked": "boolean?"}),
    "askMyAppDevicePermission": ("AppDeviceAskInput", {}),
}
REQUIRED_INPUTS = {
    "putMyAppDevice": ["platform", "device_label", "permission"],
}
VALUE_RANGES = {
    "putMyAppDevice": {
        "platform": {"enum": ["ios", "android", "mac", "win"]},
        "device_label": {"pattern": "\\S", "maxLength": 60},   # 前後の空白を外して 1〜60 字（口が確かめる）
        "permission": {"enum": ["granted", "pending", "denied"]},
        "app_version": {"maxLength": 40},
    },
}
PATH_PATTERNS = {"putMyAppDevice": {"install_id": _UUID}}

_DEVICE = {"id": "uuid", "install_id": "uuid", "platform": "string", "device_label": "string", "app_version": "string?",
           "permission": "string", "permission_at": "string", "asked_at": "string?", "last_seen_at": "string"}
RESPONSES = {
    "listMyAppDevices": ("AppDevice", dict(_DEVICE)),
    "putMyAppDevice": ("AppDevice", dict(_DEVICE)),
    "askMyAppDevicePermission": ("AppDeviceAsked", {"id": "uuid", "asked_at": "string"}),
}
# 表の列 last_seen_at は null 可だが、DB の関数 app.app_device_row が coalesce(last_seen_at, created_at) で返す
NOT_NULL_ANSWERS = {
    "listMyAppDevices.last_seen_at": "DB の関数 app.app_device_row が coalesce(last_seen_at, created_at) で返し、null にはしない（push_devices.last_seen_at は null 可）",
    "listMyAppDevices.install_id": "一覧の関数 app.app_devices が install_id の在る行だけを返す（where d.install_id is not null）",
    "listMyAppDevices.device_label": "install_id の在る行は putMyAppDevice だけが作り、device_label は必須の入力（1〜60 字）",
    "listMyAppDevices.permission_at": "DB の関数 app.app_device_row が coalesce(permission_at, created_at) で返し、null にはしない",
    "putMyAppDevice.install_id": "道の :install_id（uuid）をそのまま書いた行を返すので、null にはならない",
    "putMyAppDevice.device_label": "必須の入力（1〜60 字）を書いた行を返すので、null にはならない",
    "putMyAppDevice.permission_at": "DB の関数 app.app_device_row が coalesce(permission_at, created_at) で返し、null にはしない",
    "askMyAppDevicePermission.asked_at": "たずねた時刻を now() で書いた行の値だけを返すので、null にはならない",
    "putMyAppDevice.last_seen_at": "届けた時に last_seen_at を now() にして、同じ関数 app.app_device_row の形で返す。null にはしない（push_devices.last_seen_at は null 可）",
}
# 届ける・たずねるは新しい物を作った答えにしない（同じ端末の行を直すだけの時も同じ 200）
SUCCESS_STATUS = {
    "putMyAppDevice": 200,
    "askMyAppDevicePermission": 200,
}
# 端末の一覧は並べ替え・絞り込み・続きを受けない（1 つのログインに 20 台まで）
QUERIES = {
    "listMyAppDevices": [],
}
LIST_DETAILS = {
    "listMyAppDevices": {"sort": False, "limit_max": 20, "desc": "取得（push_devices）— 自分がアプリを入れた端末と通知の許可の状態（最後に見えた時の新しい順）", "meta": "{ limit }"},
}
META = {
    "listMyAppDevices": {"limit": {"type": "integer"}},
}
RATES = {
    "listMyAppDevices": "120/min/user",
    "putMyAppDevice": "30/min/user",
    "askMyAppDevicePermission": "6/min/user",
}
PERMS = {
    "listMyAppDevices": ("self", "自分（同じログインの人）の端末だけ。役を見ない", False),
    "putMyAppDevice": ("self", "端末そのものが自分の状態を届ける。自分の行だけ", False),
    "askMyAppDevicePermission": ("self", "自分の許可待ちの端末だけ（ほかの人・消した・失効した端末は 404）", False),
}
# 会話の一覧の問い合わせ kinds（clone・ticket をカンマでつなぐ。重なりは口が 422）・q（100 字まで）・starred（K-2057）
QUERY_RANGES = {
    "listConversations": {"kinds": {"pattern": "^(?:clone|ticket)(?:,(?:clone|ticket))?$"}, "q": {"maxLength": 100}, "starred": {"enum": ["true", "false"]}},
}

_DOWN = {"status": 503, "code": "E-PAGE-003", "body": {"error": "unavailable", "code": "E-PAGE-003"}, "errors": ["E-PAGE-003"]}
_INVALID = {"status": 422, "code": "VALIDATION_ERROR", "body": {"error": "validation_failed", "code": "VALIDATION_ERROR"}}
ERRORS_4XX = {
    "listMyAppDevices": [
        {**_DOWN, "trigger": "端末の一覧を読む DB の関数が落ちた（読むだけの口・何も変わらない）",
         "ears_form": "UNWANTED: IF 端末の一覧を読む処理で例外になったなら、Kaname は 503 と E-PAGE-003 を返し、作った行を返さない"},
    ],
    "putMyAppDevice": [
        {**_INVALID, "trigger": "platform・permission が決まった字でない／device_label が無い・空・空白だけ・61 字以上／app_version が 41 字以上／asked が真偽でない／知らない欄／:install_id が uuid でない",
         "ears_form": "UNWANTED: IF 届けた体か道の値が決まりに合わないなら、Kaname は 422 と欄の名前を返し、端末の行を足さず直さない"},
        {**_DOWN, "trigger": "端末の行を書く DB の関数が落ちた（1 つの取引なので半分だけ書いた形は無い）",
         "ears_form": "UNWANTED: IF 端末の行を書く処理で例外になったなら、Kaname は 503 と E-PAGE-003 を返し、端末の行を変えない"},
    ],
    "askMyAppDevicePermission": [
        {"status": 404, "code": "NOT_FOUND", "body": {"error": "not_found", "code": "NOT_FOUND"}, "errors": [],
         "trigger": "無い・消した・失効した・ほかの人・ほかの会社の人の端末（欄も details も付けない）",
         "ears_form": "UNWANTED: IF 自分の端末でないか無い端末にたずねたなら、Kaname は 404 を返し、在るかを漏らさず何も変えない"},
        {"status": 409, "code": "CONFLICT", "body": {"error": "conflict", "code": "CONFLICT"}, "errors": [],
         "trigger": "その端末が通知の許可を待っていない（許可あり・許可なし）",
         "ears_form": "UNWANTED: IF 許可待ちでない端末にたずねたなら、Kaname は 409 を返し、たずねた時刻を書かない"},
        {**_INVALID, "trigger": ":id が uuid でない",
         "ears_form": "UNWANTED: IF 道の :id が uuid でないなら、Kaname は 422 を返し、何も変えない"},
        {**_DOWN, "trigger": "たずねた時刻を書く DB の関数が落ちた",
         "ears_form": "UNWANTED: IF たずねた時刻を書く処理で例外になったなら、Kaname は 503 と E-PAGE-003 を返し、たずねた時刻を変えない"},
    ],
}
