# K-2034 ナレッジのアップロード（画面 knowledge・行為 A114・D-200.17）。口 3 本：
#   getKnowledgeUploadRules／uploadKnowledgeFile／submitKnowledgeUploadResult（PC の印で叩く口）。
#   体（ファイル）は口を通さず、置き場の上げ先へ直に置く。上げ終わりの受け口 POST /api/uploads/knowledge/:token/done は契約の口の外（apps/api/src/uploads/route.ts）。
#   大きさ・同時の数・断る拡張子は表 knowledge_upload_settings の行で決まる。契約に上限の数を書かない（今の値は getKnowledgeUploadRules の答え）。
#   振る舞いの本体は apps/api/src/features/F9/knowledge-upload/ と 20261228220100_knowledge_uploads.sql
_AUDIT = ["audit_events"]

SCREEN_API = {
    "knowledge": [
        ("GET", "/knowledge_uploads/rules", "A114", "knowledge_upload_settings", "getKnowledgeUploadRules", ["sessions"]),
        ("POST", "/knowledge_uploads", "A114", "knowledge_uploads", "uploadKnowledgeFile", ["knowledge_upload_settings", "knowledge_folders"]),
        ("POST", "/bridge/jobs/:id/knowledge-result", "A114", "bridge_jobs", "submitKnowledgeUploadResult",
         ["knowledge_uploads", "knowledge_pages", "knowledge_page_versions", "attachments"] + _AUDIT),
    ],
}

PERMS = {
    "getKnowledgeUploadRules": ("read", "社内の人", False),
    "uploadKnowledgeFile": ("write", "社内の人。棚ごとの書ける人（会社・グループ・自分）は口と DB の関数が決める（見えない棚は 404・書けない棚は 403）", False),
    "submitKnowledgeUploadResult": ("device", "PC の印だけ。自分の PC が取ったナレッジのファイルの仕事の結果だけ返せる", False),
}

INPUTS = {
    "uploadKnowledgeFile": ("KnowledgeUploadInput", {"shelf": "string", "group_id": "uuid?", "folder_id": "uuid?", "name": "string", "content_type": "string", "size": "integer"}),
    "submitKnowledgeUploadResult": ("KnowledgeUploadResultInput", {"result": "object?", "failed": "string?", "mismatch": "boolean?"}),
}
REQUIRED_INPUTS = {
    "uploadKnowledgeFile": ["shelf", "name", "content_type", "size"],
}
INPUT_RULES = {
    # グループの棚はどのグループかを必ず指す（K-675 の createKnowledgePage と同じ）
    "uploadKnowledgeFile": {"anyOf": [
        {"properties": {"shelf": {"enum": ["company", "me"]}}},
        {"required": ["group_id"], "properties": {"group_id": {"type": "string", "format": "uuid"}}},
    ]},
    "submitKnowledgeUploadResult": {"oneOf": [{"required": ["result"]}, {"required": ["failed"]}, {"required": ["mismatch"]}]},
}
VALUE_RANGES = {
    "uploadKnowledgeFile": {"shelf": {"enum": ["company", "group", "me"]}, "name": {"pattern": "\\S", "maxLength": 255},
                            "content_type": {"pattern": "\\S", "maxLength": 255}, "size": {"minimum": 1}},
    "submitKnowledgeUploadResult": {"failed": {"maxLength": 400}},
}

RESPONSES = {
    # ai_live は本人の PC（自分のAI）がつながっているか
    "getKnowledgeUploadRules": ("KnowledgeUploadRules", {"max_bytes": "integer", "max_files": "integer", "blocked_extensions": "string[]", "ai_live": "boolean"}),
    "uploadKnowledgeFile": ("KnowledgeUploadStarted", {"id": "uuid", "upload_url": "string", "done_url": "string", "expires_at": "string"}),
    # state は ready（案を入れた）・failed（読めない）・mismatch（顧客リスト）・discarded（人が先に書いていた）
    "submitKnowledgeUploadResult": ("KnowledgeUploadResult", {"state": "string"}),
}
SUCCESS_STATUS = {"uploadKnowledgeFile": 201, "submitKnowledgeUploadResult": 200}
RATES = {"getKnowledgeUploadRules": "120/min/user", "uploadKnowledgeFile": "60/min/user", "submitKnowledgeUploadResult": "60/min/device"}

_DOWN = {"status": 503, "code": "E-PAGE-003", "body": {"error": "unavailable", "code": "E-PAGE-003"}, "errors": ["E-PAGE-003"],
         "trigger": "DB か置き場の関門が使えない（1 つの取引なので何も残らない）",
         "ears_form": "UNWANTED: IF アップロードの行を読み書きできないなら、Kaname は 503 と E-PAGE-003 を返し、何も残さない"}
_INVALID = {"status": 422, "code": "VALIDATION_ERROR", "body": {"error": "validation_failed", "details": []}, "errors": [],
            "trigger": "欄が無い・型が違う・長すぎる・大きさが 1 より小さい・グループの棚なのに group_id が無い・知らない欄（strict）",
            "ears_form": "UNWANTED: IF 入力の形が決まりに合わないなら、Kaname は 422 と欄ごとの理由を返し、何も作らない"}


def _knw(status, n, error, trigger, ears):
    code = "E-KNW-%d" % n
    return {"status": status, "code": code, "body": {"error": error, "code": code}, "errors": [code], "trigger": trigger, "ears_form": "UNWANTED: IF " + ears}


ERRORS_4XX = {
    "getKnowledgeUploadRules": [dict(_DOWN)],
    "uploadKnowledgeFile": [
        {"status": 403, "code": "FORBIDDEN", "body": {"error": "forbidden", "code": "FORBIDDEN"}, "errors": [],
         "trigger": "見える棚だが、その人が書けない（会社の棚は管理者・グループの棚はそのグループを管理する人）",
         "ears_form": "UNWANTED: IF 書けない棚へのアップロードなら、Kaname は 403 を返し、何も作らない"},
        {"status": 404, "code": "NOT_FOUND", "body": {"error": "not_found", "code": "NOT_FOUND"}, "errors": [],
         "trigger": "グループかフォルダが無い・見えない・消した・別の棚・別の会社（在るかを漏らさない）",
         "ears_form": "UNWANTED: IF 置く棚かフォルダが無いか見えないなら、Kaname は 404 を返し、在るかを漏らさず何も作らない"},
        _knw(409, 133, "conflict", "上げている途中の自分のファイルが、同時の数の上限に達している",
             "同時にアップロードできる数を超えるなら、Kaname は 409 と E-KNW-133 を返し、何も作らない"),
        _knw(422, 130, "too_large", "大きさが、その会社に今効く 1 つの上限を超えている",
             "ファイルが上限より大きいなら、Kaname は 422 と E-KNW-130 を返し、何も作らない"),
        _knw(422, 131, "unsupported_media_type", "名前のどこかの拡張子が、断る形式の並びに在る",
             "実行できる形式のファイルなら、Kaname は 422 と E-KNW-131 を返し、何も作らない"),
        dict(_INVALID), dict(_DOWN),
    ],
    "submitKnowledgeUploadResult": [
        {"status": 401, "code": "UNAUTHENTICATED", "body": {"error": "unauthenticated", "code": "UNAUTHENTICATED"},
         "trigger": "PC の印が無い・形の違う印・失効した PC の印",
         "ears_form": "UNWANTED: IF PC の印が無いか失効しているなら、Kaname は 401 を返し、何も書かない"},
        {"status": 403, "code": "FORBIDDEN", "body": {"error": "forbidden", "code": "FORBIDDEN"},
         "trigger": "画面のログインの人・ゲストの文脈（PC の印でない）",
         "ears_form": "UNWANTED: IF PC の印でない人が結果を返そうとしたなら、Kaname は 403 を返し、何も書かない"},
        {"status": 404, "code": "NOT_FOUND", "body": {"error": "not_found", "code": "NOT_FOUND"}, "errors": [],
         "trigger": "仕事が無い・この PC が受け取った物でない・ナレッジのファイルの仕事でない・動いていない（在るかを漏らさない）",
         "ears_form": "UNWANTED: IF この PC が受け取った動いているナレッジのファイルの仕事でないなら、Kaname は 404 を返し、何も書かない"},
        {"status": 422, "code": "VALIDATION_ERROR", "body": {"error": "validation_failed", "details": []}, "errors": [],
         "trigger": "result・failed・mismatch のちょうど 1 つでない・案の形や長さが決まりに合わない・知らない欄",
         "ears_form": "UNWANTED: IF 入力が決まりに合わないなら、Kaname は 422 と欄ごとの理由を返し、下書きを変えない"},
        dict(_DOWN),
    ],
}
