# K-2043 支払い方法とカードの引き落としの口 4 本の契約の形の表に足す分（K-325 の断片）。入力と答えの形は screen_api.d/K-2043.py のまま
REQUIRED_INPUTS = {
    "saveCard": {"setup_ref"},
}
NO_REQUIRED_INPUTS = {
    "startCardSetup": "体は空の形（欄を持たない・K-2043）。会社はログインの人の会社で決まる。知らない欄は 422（契約の strict）",
    "chargeOpsCardInvoices": "体は空の形（欄を持たない・K-2043）。引き落とす物と額は DB の待ちの請求書で決まる。知らない欄は 422（契約の strict）",
}
PATH_PATTERNS = {}
VALUE_RANGES = {
    "saveCard": {"setup_ref": {"minLength": 1, "maxLength": 255, "pattern": "^[A-Za-z0-9_]+$"}},
}
UNEXPRESSIBLE_422: dict = {}
AGENT_ANSWERS = {}
