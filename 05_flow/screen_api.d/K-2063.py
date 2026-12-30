# K-2063 DPA の雛形（PDF）を置く・差し替える・会社の側で開く（D-217・D-085）。運営の口 3 本と、会社の設定の口 1 本：
#   startOpsDpaUpload（上げ先と 1 回だけの印を出す。体は口を通さず置き場へ直に置く）／placeOpsDpaTemplate（置いた体を確かめて新しい版にする・答えは OpsDisclosure）／
#   getOpsDpaFile（今の雛形の期限つき URL）／getWorkspaceDpa（公開中の開示資料の版が持つ雛形だけ。どの PDF かはサーバーが決める）。
#   大きさの上限は表 disclosure_settings の dpa_max_bytes（契約に数を書かない。今の値は getOpsDisclosure の答え）。
#   振る舞いの本体は apps/api/src/features/F12/ops-disclosure/dpa.ts・features/F10/workspace/dpa.ts と 20261230110000_dpa_templates.sql
SCREEN_API = {
    "ops-disclosure": [
        ("POST", "/ops/disclosure/dpa/uploads", "A86", "dpa_uploads", "startOpsDpaUpload", ["disclosure_settings", "ops_audit_events"]),
        ("POST", "/ops/disclosure/dpa", "A86", "dpa_templates", "placeOpsDpaTemplate",
         ["dpa_uploads", "disclosure_settings", "disclosure_versions", "subprocessors", "ops_audit_events"]),
        ("GET", "/ops/disclosure/dpa/file", "A86", "dpa_templates", "getOpsDpaFile", []),
    ],
    "company-settings": [
        ("GET", "/workspace/dpa", "A75", "dpa_templates", "getWorkspaceDpa", ["disclosure_versions", "permissions"]),
    ],
}

PERMS = {
    "startOpsDpaUpload": ("ops:notice", "お知らせを持つ運営の人（版を出す口と同じ・D-217）", False),
    "placeOpsDpaTemplate": ("ops:notice", "同上。印を出してもらった本人だけが置ける", False),
    "getOpsDpaFile": ("ops:any", "運営の人なら誰でも。まだ会社に出していない雛形も開ける", False),
    "getWorkspaceDpa": ("write", "会社の設定を読める人（getWorkspaceSettings と同じ・口の中で決める）。どれでもなければ 403", False),
}

# 体は strict（知らない欄は 422）
INPUTS = {
    "startOpsDpaUpload": ("OpsDpaUploadInput", {"name": "string", "content_type": "string", "size": "integer"}),
    "placeOpsDpaTemplate": ("OpsDpaTemplateInput", {"token": "string", "checked_on": "string", "checked_note": "string"}),
}
REQUIRED_INPUTS = {
    "startOpsDpaUpload": ["name", "content_type", "size"],
    "placeOpsDpaTemplate": ["token", "checked_on", "checked_note"],
}
VALUE_RANGES = {
    "startOpsDpaUpload": {"name": {"pattern": "\\S", "maxLength": 255}, "content_type": {"pattern": "\\S", "maxLength": 255},
                          "size": {"minimum": 1}},
    # 印の形の誤りは 422 にせず、使えない印と同じ E-DISC-010。日は形だけ（無い日は口が 422 にする）
    "placeOpsDpaTemplate": {"token": {"minLength": 1, "maxLength": 200}, "checked_on": {"pattern": "^\\d{4}-\\d{2}-\\d{2}$"},
                            "checked_note": {"pattern": "\\S", "maxLength": 200}},
}
SUCCESS_STATUS = {"startOpsDpaUpload": 201, "placeOpsDpaTemplate": 200}

RESPONSES = {
    "startOpsDpaUpload": ("OpsDpaUploadStarted", {"upload_url": "string", "token": "string", "expires_at": "string"}),
    # 形は K-2026.py の _DISCLOSURE と同じ（同じ名前の答えなので、片方を変えたら両方を変える）
    "placeOpsDpaTemplate": ("OpsDisclosure", {"versions": "array", "has_diff": "boolean", "can_edit": "boolean", "subprocessors": "array",
                                              "notice_days": "integer", "today": "string", "dpa": "object?", "dpa_max_bytes": "integer"}),
    "getOpsDpaFile": ("OpsDpaFile", {"url": "string", "expires_at": "string"}),
    # dpa は { version, file_name, size, released_at, url, expires_at } か null（まだ会社に出した雛形が無い）
    "getWorkspaceDpa": ("WorkspaceDpa", {"dpa": "object?"}),
}
RATES = {"getOpsDpaFile": "60/min/user"}


def _disc(status, n, error, trigger, ears):
    code = "E-DISC-%03d" % n
    return {"status": status, "code": code, "body": {"error": error, "code": code}, "errors": [code], "trigger": trigger, "ears_form": "UNWANTED: IF " + ears}


_INVALID = {"status": 422, "code": "VALIDATION_ERROR", "body": {"error": "validation_failed", "details": []}, "errors": [],
            "trigger": "欄が無い・型が違う・空・長すぎる・日の形でない・無い日・知らない欄（strict）",
            "ears_form": "UNWANTED: IF 入力の形が決まりに合わないなら、Kaname は 422 と欄ごとの理由を返し、何も残さない"}
ERRORS_4XX = {
    "startOpsDpaUpload": [
        _disc(422, 8, "validation", "名乗った種類が application/pdf でない。欄・details は付けない",
              "選んだファイルが PDF でないなら、Kaname は 422 と E-DISC-008 を返し、行も記録も書かない"),
        _disc(422, 9, "validation", "大きさが disclosure_settings の dpa_max_bytes を超えている。detail は { max_bytes }",
              "ファイルが上限より大きいなら、Kaname は 422 と E-DISC-009 と上限を返し、行も記録も書かない"),
        dict(_INVALID),
    ],
    "placeOpsDpaTemplate": [
        _disc(409, 10, "conflict", "印が無い・形が違う・期限切れ・もう使った・ほかの人の印・まだ上がっていない・名乗った大きさと違う",
              "印が使えないかファイルがまだ上がっていないなら、Kaname は 409 と E-DISC-010 を返し、版も記録も書かない"),
        _disc(422, 8, "validation", "置かれた中身の頭が %PDF- でないか、終わり近くに %%EOF が無い。置かれた物は消す",
              "置かれた中身が PDF でないなら、Kaname は 422 と E-DISC-008 を返し、置かれた物を消して版も記録も書かない"),
        _disc(422, 9, "validation", "置かれた中身が上限より大きい（上げた後に上限を下げた時を含む）。detail は { max_bytes }。置かれた物は消す",
              "置かれた中身が上限より大きいなら、Kaname は 422 と E-DISC-009 と上限を返し、置かれた物を消して版も記録も書かない"),
        dict(_INVALID),
    ],
    "getOpsDpaFile": [
        {"status": 404, "code": "NOT_FOUND", "body": {"error": "not_found", "code": "NOT_FOUND"}, "errors": [],
         "trigger": "雛形をまだ 1 つも置いていない。欄・details は付けない",
         "ears_form": "UNWANTED: IF 雛形がまだ無いなら、Kaname は 404 を返す"},
    ],
    "getWorkspaceDpa": [
        {"status": 403, "code": "FORBIDDEN", "body": {"error": "forbidden", "code": "FORBIDDEN"},
         "trigger": "会社の設定を読めない人（管理者でなく、「誰ができるか」で可にもなっていない）・運営の人・ゲスト",
         "ears_form": "UNWANTED: IF 会社の設定を読めない人なら、Kaname は 403 を返し、雛形が在るかも返さない"},
    ],
}
