# K-1951 AI との連携の口 4 つ（自分の設定 › AI との連携・決める人 2026-12-27「うん、進めて。」・D-199.1〜D-199.5）
#   ChatGPT を OpenAI の公式のログインの口（Sign in with ChatGPT・OpenID Connect と PKCE）で連携する。提供元は chatgpt だけ
#   getMyAiLinks：自分の連携の状態（available.chatgpt＝この環境で使えるか・items＝提供元ごとに linked／waiting）。token は返さない
#   startChatgptLink：連携を始める。ブラウザで開く URL を返す（PKCE S256・state・nonce。途中の値は 10 分で切れる）
#   finishChatgptLink：許した後の戻り（code・state）を受け、token を預け先（C8）に置いて「連携済み」にする
#   removeChatgptLink：連携を外す（預けた token を失効させ、発行元に取り消す口が在れば取り消す。結果は upstream）
SCREEN_API = {
    "account": [
        ("GET", "/me/ai-links", "A74", "members", "getMyAiLinks", []),
        ("POST", "/me/ai-links/chatgpt/start", "A74", "members", "startChatgptLink", []),
        ("POST", "/me/ai-links/chatgpt/finish", "A74", "members", "finishChatgptLink", ["credentials"]),
        ("DELETE", "/me/ai-links/chatgpt", "A74", "members", "removeChatgptLink", ["credentials"]),
    ],
}

PERMS = {
    "getMyAiLinks": ("self", "自分の連携だけ（D-199.2）", False),
    "startChatgptLink": ("self", "ログイン中の本人（自分の ChatGPT のアカウントを連携する・D-199.1）", False),
    "finishChatgptLink": ("self", "連携を始めた本人（state は始めた人の物だけ通す・D-199.1）", False),
    "removeChatgptLink": ("self", "自分の連携だけ（D-199.2）", False),
}

# 始める口は体なし（strict・ほかの欄は 422）。戻りの口は code と state（どちらも必須）
INPUTS = {
    "startChatgptLink": ("ChatgptLinkStartInput", {}),
    "finishChatgptLink": ("ChatgptLinkFinishInput", {"code": "string", "state": "string"}),
}

REQUIRED_INPUTS = {"finishChatgptLink": ["code", "state"]}

# 発行元が返す code は 4000 字まで・state は Kaname が出した値（43 字）で 200 字まで。空は通さない
VALUE_RANGES = {
    "finishChatgptLink": {
        "code": {"minLength": 1, "maxLength": 4000},
        "state": {"minLength": 1, "maxLength": 200},
    },
}

RESPONSES = {
    "getMyAiLinks": ("MyAiLinks", {"available": "object", "items": "array"}),
    "startChatgptLink": ("ChatgptLinkStarted", {"url": "string"}),
    "finishChatgptLink": ("ChatgptLinkState", {"provider": "string", "state": "string"}),
    "removeChatgptLink": ("ChatgptLinkRemoved", {"provider": "string", "state": "string", "upstream": "string"}),
}

_DOWN = {"status": 503, "code": "E-PAGE-003", "body": {"error": "unavailable", "code": "E-PAGE-003"}, "errors": ["E-PAGE-003"]}
_NF = {"status": 404, "code": "NOT_FOUND", "body": {"error": "not_found", "code": "NOT_FOUND"}}
_CONFLICT = {"status": 409, "code": "CONFLICT", "body": {"error": "conflict", "code": "CONFLICT"}}
_EXT = {"status": 502, "code": "EXTERNAL_FAILED", "body": {"error": "external_failed", "code": "EXTERNAL_FAILED"}}

ERRORS_4XX = {
    "getMyAiLinks": [
        {**_DOWN, "trigger": "DB が落ちた（読むだけの口・何も変わらない）",
         "ears_form": "UNWANTED: IF 連携の状態を読む処理で例外になったなら、Kaname は 503 と E-PAGE-003 を返し、作った状態を返さない"},
    ],
    "startChatgptLink": [
        {**_CONFLICT, "trigger": "この環境に公式のログインの口の設定（client ID など）が無い",
         "ears_form": "UNWANTED: IF この環境に連携の設定が無いなら、Kaname は 409 と CONFLICT を返し、外へ出ず、途中の行も作らない"},
        {**_EXT, "trigger": "発行元の案内に届かない・発行元の名前が設定と違う・口が https でない・口が許した名前の外・PKCE（S256）が使えない",
         "ears_form": "UNWANTED: IF 発行元の案内を読めない・案内が決まりに合わないなら、Kaname は 502 と EXTERNAL_FAILED を返し、途中の行を作らない"},
        {**_DOWN, "trigger": "DB が落ちた（途中の行は作られない）",
         "ears_form": "UNWANTED: IF 始める処理で例外になったなら、Kaname は 503 と E-PAGE-003 を返し、URL を返さない"},
    ],
    "finishChatgptLink": [
        {**_NF, "trigger": "その state で始めた連携が無い・ほかの人が始めた state・もう 1 回使った state",
         "ears_form": "UNWANTED: IF その state の途中の行が自分の物でない・無いなら、Kaname は 404 と NOT_FOUND を返し、発行元へ出ず、連携の行を作らない"},
        {**_CONFLICT, "trigger": "この環境に設定が無い・発行元が code を断った・ID token が違う（署名・発行元・宛先・期限・nonce・本人の id）・プランを使う許しが付かなかった",
         "ears_form": "UNWANTED: IF 連携を確かめられなかったなら、Kaname は 409 と CONFLICT を返し、token を預けず、連携の行を作らない"},
        {"status": 410, "code": "GONE", "body": {"error": "gone", "code": "GONE"},
         "trigger": "始めてから 10 分を過ぎた",
         "ears_form": "UNWANTED: IF 途中の行の期限が切れていたなら、Kaname は 410 と GONE を返し、発行元へ出ず、連携の行を作らない"},
        {**_EXT, "trigger": "発行元の案内・token の口・鍵の口に届かない・5xx・答えの形が違う",
         "ears_form": "UNWANTED: IF 発行元に届かない・答えの形が違うなら、Kaname は 502 と EXTERNAL_FAILED を返し、連携の行を作らない"},
        {**_DOWN, "trigger": "預け先に置けない・連携の行を書けない・DB が落ちた（預けた token は残さない）",
         "ears_form": "UNWANTED: IF 預ける・書く処理が失敗したなら、Kaname は 503 と E-PAGE-003 を返し、預けた token を失効させる"},
    ],
    "removeChatgptLink": [
        {**_NF, "trigger": "連携していない",
         "ears_form": "UNWANTED: IF 自分の連携の行が無いなら、Kaname は 404 と NOT_FOUND を返し、何も変えない"},
        {**_DOWN, "trigger": "DB が落ちた",
         "ears_form": "UNWANTED: IF 外す処理で例外になったなら、Kaname は 503 と E-PAGE-003 を返す"},
    ],
}

# どの口も状態を変えるか読むだけで、行を作って返す口ではない（200）
SUCCESS_STATUS = {
    "startChatgptLink": 200,
    "finishChatgptLink": 200,
    "removeChatgptLink": 200,
}
