# K-758 自分の AI に言う口（sendConversationMessage）と止める口（stopConversation）の入力・答え・断りの表（K-325 の断片）
#   振る舞いの本体は apps/api/src/features/F5/talk/say.ts（DB の関数 app.clone_talk_say・app.talk_stop・0 から作った 20261125023800）。
#   「使う表」と PERMS の説明は本体 05_flow/screen_api.py の前からある行を直した。
#   言う口の体は text と provider・seeing・attachment_ids（付けるファイル・K-2066）だけ（引用・許可のモード・分岐・場所の文脈は受けない・D-153.16）。字は書いたとおりに残す（長さの上限は書かない・D-130.3）
INPUTS = {
    # provider は答える AI（K-1952）：無ければ claude（本人の PC の AI）。chatgpt は連携した人だけ（サーバーの側で動かす）
    # seeing は右のパネルで見ている物（K-2062）：無ければ今までどおり。中身はサーバーが、話した人の見られる物だけを AI の文脈に足す
    "sendConversationMessage": ("ConversationSay", {"text": "string", "provider": "string", "seeing": "object", "attachment_ids": "uuid[]"}),
    # 止める口は中身を受けない：空の体 {} だけ（体なしは入口が 422 body・欄を付けると strict で 422）
    "stopConversation": ("ConversationStopInput", {}),
}
# 見ている物（seeing・K-2062）。label は画面の札の字・id はどちらか 1 つまで（apps/api/src/features/F5/talk/seeing.ts と同じ決まり）
_SEEING = {"type": "object", "additionalProperties": False, "required": ["label"],
           "properties": {"label": {"type": "string", "pattern": "\\S", "maxLength": 200},
                          "ticket_id": {"type": "string", "format": "uuid"},
                          "page_id": {"type": "string", "format": "uuid"}},
           "not": {"required": ["ticket_id", "page_id"]}}
VALUE_RANGES = {
    "sendConversationMessage": {"text": {"pattern": "\\S"}, "provider": {"enum": ["claude", "chatgpt"]}, "seeing": _SEEING},   # 前後の空白（全角の空白を含む）だけの字は 422
}
REQUIRED_INPUTS = {
    "sendConversationMessage": ["text"],
}
RESPONSES = {
    # 言った答え（鍵ちょうど 3）：人の言葉の行の id・会話・PC が取りに来る仕事
    "sendConversationMessage": ("ConversationSaid", {"id": "string", "conversation_id": "string", "job_id": "string"}),
    # 止めた答え：stopping（動いている物に合図）・cancelled（待っている物だけを取りやめた）・none（止める物が無い）
    "stopConversation": ("ConversationStopped", {"state": "string"}),
}
_NOT_FOUND = {"status": 404, "code": "NOT_FOUND", "body": {"error": "not_found", "code": "NOT_FOUND"}, "errors": [],
              "trigger": "自分の会話でない（同じグループの別の人・別の会社）・無い・消した会話（欄も details も付けない）",
              "ears_form": "UNWANTED: IF 自分の会話でないか無い会話に言う・止めるなら、Kaname は 404 を返し、在るかを漏らさず何も変えない"}
_DOWN = {"status": 503, "code": "E-PAGE-003", "body": {"error": "unavailable", "code": "E-PAGE-003"}, "errors": ["E-PAGE-003"],
         "trigger": "言う・止める DB の関数が落ちた（使えない・例外・証跡が書けない）",
         "ears_form": "UNWANTED: IF 言う・止める DB の関数が落ちたなら、Kaname は 503 と E-PAGE-003 を返し、取引ごと戻して何も変えない"}
ERRORS_4XX = {
    "sendConversationMessage": [
        dict(_NOT_FOUND),
        {"status": 409, "code": "E-LIM-004", "body": {"error": "conflict", "code": "E-LIM-004", "href": ""}, "errors": ["E-LIM-004"],
         "trigger": "つながっている自分の PC が無く、会社の AI（運営が用意する API）が今月の枠を使い切っている（K-2042）。href は使う AI を選ぶ画面（管理者は /settings/llm、ほかの人は /account/ai-link）",
         "ears_form": "UNWANTED: IF 自分の PC が無く会社の AI が今月の枠を使い切っているなら、Kaname は AI を呼ばずに 409 と E-LIM-004 と使う AI を選ぶ画面の道（href）を返し、行も仕事も作らない"},
        {"status": 409, "code": "E-TALK-010", "body": {"error": "conflict", "code": "E-TALK-010"}, "errors": ["E-TALK-010"],
         "trigger": "つながっている自分の PC が無い（外した・まだつないでいない。別の人の PC は数えない）",
         "ears_form": "UNWANTED: IF つながっている自分の PC が無いなら、Kaname は 409 と E-TALK-010 を返し、行も仕事も作らない"},
        {"status": 409, "code": "CONFLICT", "body": {"error": "conflict", "code": "CONFLICT"}, "errors": [],
         "trigger": "provider に chatgpt を選んだが、ChatGPT と連携していない（K-1952）",
         "ears_form": "UNWANTED: IF ChatGPT と連携していない人が provider に chatgpt を選んで言うなら、Kaname は 409 を返し、行も仕事も作らない"},
        {"status": 409, "code": "E-TALK-011", "body": {"error": "conflict", "code": "E-TALK-011"}, "errors": ["E-TALK-011"],
         "trigger": "自分の AI との会話でない会話（チケットの会話・作る画面の会話）にこの口から言った",
         "ears_form": "UNWANTED: IF 自分の AI との会話でない会話にこの口から言うなら、Kaname は 409 と E-TALK-011 を返し、何も変えない"},
        {"status": 409, "code": "E-TALK-012", "body": {"error": "conflict", "code": "E-TALK-012"}, "errors": ["E-TALK-012"],
         "trigger": "1 つの会話で待っている仕事が 20 ある（終わった・止まった・取りやめた仕事は数えない）",
         "ears_form": "UNWANTED: IF 1 つの会話で待っている仕事が 20 あるなら、Kaname は 409 と E-TALK-012 を返し、21 個目を積まない"},
        {"status": 422, "code": "VALIDATION_ERROR", "body": {"error": "validation_failed", "code": "VALIDATION_ERROR"},
         "trigger": "text が無い・空・空白だけ（全角も）・文字でない／provider が claude・chatgpt でない／seeing の形が違う（label が無い・空白だけ・200 字を超える・id が uuid でない・ticket_id と page_id の両方）／契約に無い項目（quote・permission_mode・context・branch_from ほか）",
         "ears_form": "UNWANTED: IF 言う体の形が契約に合わないなら、Kaname は 422 と欄の名前を返し、何も変えない"},
        dict(_DOWN),
        # ---- K-2066：付けるファイル（attachment_ids）の断り。書く前に確かめるので何も残らない
        {"status": 404, "code": "E-ATT-007", "body": {"error": "not_found", "code": "E-ATT-007"}, "errors": ["E-ATT-007"],
         "trigger": "attachment_idsに、使えないファイルが在る（ほかの人が上げた物・別の会社・もうどこかに付けた物・消した物・無い id）",
         "ears_form": "UNWANTED: IF 付けるファイルが使えない物なら、Kaname は 404 と E-ATT-007 を返し、在るかを漏らさず行も仕事も作らない"},
        {"status": 410, "code": "E-ATT-006", "body": {"error": "gone", "code": "E-ATT-006"}, "errors": ["E-ATT-006"],
         "trigger": "上げてから付けないまま、決まった日数（getAttachmentRules の unattached_days）が過ぎた",
         "ears_form": "UNWANTED: IF 付けるファイルの期限が過ぎているなら、Kaname は 410 と E-ATT-006 を返し、行も仕事も作らない"},
        {"status": 422, "code": "E-ATT-005", "body": {"error": "validation_failed", "code": "E-ATT-005"}, "errors": ["E-ATT-005"],
         "trigger": "1 回に付ける数が、決まった数（getAttachmentRules の max_files）を超える",
         "ears_form": "UNWANTED: IF 付けるファイルが決まった数を超えるなら、Kaname は 422 と E-ATT-005 を返し、行も仕事も作らない"},
    ],
    "stopConversation": [
        dict(_NOT_FOUND),
        {"status": 422, "code": "VALIDATION_ERROR", "body": {"error": "validation_failed", "code": "VALIDATION_ERROR"},
         "trigger": "体が無い・JSON でない・空の体 {} でない（欄を付けた）",
         "ears_form": "UNWANTED: IF 止める口の体が空の {} でないなら、Kaname は 422 を返し、何も止めない"},
        dict(_DOWN),
    ],
}

# 答えの conversation_id・job_id は null にならない（messages の列は null 可・K144-SHAPE-013）。DB の関数 app.talk_enqueue が見つけた会話の id と、
#   作った仕事の id（作れなければ no_pc で断る）を入れて返す
NOT_NULL_ANSWERS = {
    "sendConversationMessage.conversation_id": "DB の関数 app.talk_enqueue が持ち主の会話を見つけたときだけその id を返し、無ければ not_found で断る（messages.conversation_id は null 可）",
    "sendConversationMessage.job_id": "DB の関数 app.talk_enqueue が作った仕事の id を返し、作れなければ no_pc で断る（messages.job_id は null 可）",
}
