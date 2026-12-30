# K-763 チケットの中で話す口（getTicketAgentSession・sendTicketAgentMessage）の入力・答え・断りの表（K-325 の断片）
#   振る舞いの本体は apps/api/src/features/F5/talk/ticket.ts（DB の関数 app.ticket_talk_conversation・app.ticket_talk_say・20261125024300）。
#   本体 05_flow/screen_api.py の口の行と PERMS（読む read・言う write）はそのまま。
#   言う口の体は text と attachment_ids（付けるファイル・K-2066）だけ（引用・許可のモード・前の道すじの欄は受けない・D-153.16）。字は書いたとおりに残す（長さの上限は書かない・D-130.3）
INPUTS = {
    "sendTicketAgentMessage": ("TicketAgentMessageInput", {"text": "string", "attachment_ids": "uuid[]"}),
}
VALUE_RANGES = {
    "sendTicketAgentMessage": {"text": {"pattern": "\\S"}},   # 前後の空白（全角の空白を含む）だけの字は 422
}
REQUIRED_INPUTS = {
    "sendTicketAgentMessage": ["text"],
}
RESPONSES = {
    # そのチケットの自分の会話の今（鍵ちょうど 6・K-757 の ConversationView と同じ鍵）。会話がまだ無ければ conversation が null・messages が空
    "getTicketAgentSession": ("TicketAgentSession", {"conversation": "object?", "messages": "array", "has_more": "boolean",
                                                     "running_job_id": "uuid?", "work": "object?", "stopped": "object?"}),
    # 言った答え（鍵ちょうど 3）：人の言葉の行の id・会話・PC が取りに来る仕事
    "sendTicketAgentMessage": ("TicketAgentSent", {"id": "uuid", "conversation_id": "uuid", "job_id": "uuid"}),
}
_NOT_FOUND = {"status": 404, "code": "NOT_FOUND", "body": {"error": "not_found", "code": "NOT_FOUND"}, "errors": [],
              "trigger": "チケットが見えない（見えない人・別の会社）・無い・消したチケット（欄も details も付けない）",
              "ears_form": "UNWANTED: IF 見えないか無いチケットの会話を開く・言うなら、Kaname は 404 を返し、在るかを漏らさず何も変えない"}
_DOWN = {"status": 503, "code": "E-PAGE-003", "body": {"error": "unavailable", "code": "E-PAGE-003"}, "errors": ["E-PAGE-003"],
         "trigger": "チケットの会話を読む・言う DB の関数が落ちた（使えない・例外・証跡が書けない・文脈が組めない）",
         "ears_form": "UNWANTED: IF チケットの会話を読む・言う DB の関数が落ちたなら、Kaname は 503 と E-PAGE-003 を返し、取引ごと戻して何も変えない"}
ERRORS_4XX = {
    "getTicketAgentSession": [dict(_NOT_FOUND), dict(_DOWN)],
    "sendTicketAgentMessage": [
        {"status": 403, "code": "FORBIDDEN", "body": {"error": "forbidden", "code": "FORBIDDEN"}, "errors": [],
         "trigger": "チケットは見えるが書けない（見るだけの人・担当が替わった前の担当者・書く権限を外された人）",
         "ears_form": "UNWANTED: IF チケットが見えるが書けない人が言うなら、Kaname は 403 を返し、会話も仕事も作らない"},
        dict(_NOT_FOUND),
        {"status": 409, "code": "E-LIM-004", "body": {"error": "conflict", "code": "E-LIM-004", "href": ""}, "errors": ["E-LIM-004"],
         "trigger": "つながっている自分の PC が無く、会社の AI（運営が用意する API）が今月の枠を使い切っている（K-2042）。href は使う AI を選ぶ画面（管理者は /settings/llm、ほかの人は /account/ai-link）",
         "ears_form": "UNWANTED: IF 自分の PC が無く会社の AI が今月の枠を使い切っているなら、Kaname は AI を呼ばずに 409 と E-LIM-004 と使う AI を選ぶ画面の道（href）を返し、作りかけの会話ごと戻して何も残さない"},
        {"status": 409, "code": "E-TALK-050", "body": {"error": "conflict", "code": "E-TALK-050"}, "errors": ["E-TALK-050"],
         "trigger": "つながっている自分の PC が無い（まだつないでいない・外した）",
         "ears_form": "UNWANTED: IF つながっている自分の PC が無いなら、Kaname は 409 と E-TALK-050 を返し、作りかけの会話ごと戻して何も残さない"},
        {"status": 409, "code": "E-TALK-012", "body": {"error": "conflict", "code": "E-TALK-012"}, "errors": ["E-TALK-012"],
         "trigger": "このチケットの自分の会話で待っている仕事が 20 ある（終わった・止まった・取りやめた仕事は数えない）",
         "ears_form": "UNWANTED: IF 1 つの会話で待っている仕事が 20 あるなら、Kaname は 409 と E-TALK-012 を返し、21 個目を積まない"},
        {"status": 422, "code": "VALIDATION_ERROR", "body": {"error": "validation_failed", "code": "VALIDATION_ERROR"},
         "trigger": "text が無い・空・空白だけ（全角も）・文字でない／契約に無い項目（conversation_id・quote・permission_mode ほか）",
         "ears_form": "UNWANTED: IF 言う体の形が契約に合わないなら、Kaname は 422 と欄の名前を返し、何も変えない"},
        dict(_DOWN),
        # ---- K-2066：付けるファイル（attachment_ids）の断り。書く前に確かめるので何も残らない
        {"status": 404, "code": "E-ATT-007", "body": {"error": "not_found", "code": "E-ATT-007"}, "errors": ["E-ATT-007"],
         "trigger": "attachment_idsに、使えないファイルが在る（ほかの人が上げた物・別の会社・もうどこかに付けた物・消した物・無い id）",
         "ears_form": "UNWANTED: IF 付けるファイルが使えない物なら、Kaname は 404 と E-ATT-007 を返し、在るかを漏らさず会話も仕事も作らない"},
        {"status": 410, "code": "E-ATT-006", "body": {"error": "gone", "code": "E-ATT-006"}, "errors": ["E-ATT-006"],
         "trigger": "上げてから付けないまま、決まった日数（getAttachmentRules の unattached_days）が過ぎた",
         "ears_form": "UNWANTED: IF 付けるファイルの期限が過ぎているなら、Kaname は 410 と E-ATT-006 を返し、会話も仕事も作らない"},
        {"status": 422, "code": "E-ATT-005", "body": {"error": "validation_failed", "code": "E-ATT-005"}, "errors": ["E-ATT-005"],
         "trigger": "1 回に付ける数が、決まった数（getAttachmentRules の max_files）を超える",
         "ears_form": "UNWANTED: IF 付けるファイルが決まった数を超えるなら、Kaname は 422 と E-ATT-005 を返し、会話も仕事も作らない"},
    ],
}

# 答えの conversation_id・job_id は null にならない（messages の列は null 可・K144-SHAPE-013）。DB の関数 app.ticket_talk_say（中で app.talk_enqueue） が会話の id と作った仕事の id を入れて返し、
#   作れなければ error で断る（答えの 201 に null は出ない）
NOT_NULL_ANSWERS = {
    "sendTicketAgentMessage.conversation_id": "DB の関数 app.ticket_talk_say（中で app.talk_enqueue） が会話の id を入れて返し、会話が無ければ error で断る（messages.conversation_id は null 可）",
    "sendTicketAgentMessage.job_id": "DB の関数 app.ticket_talk_say（中で app.talk_enqueue） が作った仕事の id を返し、作れなければ no_pc ほかの error で断る（messages.job_id は null 可）",
}
