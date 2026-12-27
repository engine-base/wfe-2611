# K-1951 AI との連携の口の契約の形の表に足す分（K-325 の断片）
#   体を受けるのは 2 つ：startChatgptLink は空の形（strict）、finishChatgptLink は code と state（どちらも必須）
REQUIRED_INPUTS = {"finishChatgptLink": {"code", "state"}}
NO_REQUIRED_INPUTS = {
    "startChatgptLink": "体は空の形（K-1951）。連携する人はログインの本人、提供元は道（chatgpt）で決まる。{} で 200。知らない欄は 422（契約の strict）",
}
PATH_PATTERNS = {}
VALUE_RANGES = {
    "finishChatgptLink": {
        "code": {"minLength": 1, "maxLength": 4000},
        "state": {"minLength": 1, "maxLength": 200},
    },
}
UNEXPRESSIBLE_422 = {}
AGENT_ANSWERS = {}
