# K-2031 アプリの端末と通知の許可の状態の口（putMyAppDevice・askMyAppDevicePermission）の契約の形の表に足す分（K-325 の断片）
#   一覧 listMyAppDevices は体を受けない GET（足す行は無い）。たずねるは空の体（strict）
REQUIRED_INPUTS = {
    "putMyAppDevice": {"platform", "device_label", "permission"},   # screen_api.d/K-2031.py の REQUIRED_INPUTS と同じ
}
NO_REQUIRED_INPUTS = {
    "askMyAppDevicePermission": "体は空の形（K-2031）。端末は道の :id で指す。体なしで 200（許可待ちの自分の端末）。知らない欄は 422（契約の strict）",
}
PATH_PATTERNS = {}
VALUE_RANGES = {
    "putMyAppDevice": {   # screen_api.d/K-2031.py の VALUE_RANGES と同じ
        "platform": {"enum": ["ios", "android", "mac", "win"]},
        "device_label": {"pattern": "\\S", "maxLength": 60},
        "permission": {"enum": ["granted", "pending", "denied"]},
        "app_version": {"maxLength": 40},
    },
}
UNEXPRESSIBLE_422 = {}
AGENT_ANSWERS = {}
