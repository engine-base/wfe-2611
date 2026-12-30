# K-2026 運営：開示資料（画面 /ops/disclosure・D-085・D-200.5）。運営の口 4 本：
#   getOpsDisclosure（版の一覧・サブプロセッサ・何日前に知らせるか を 1 回で読む・運営の人なら誰でも・直せるかは can_edit）／
#   publishOpsDisclosure（設計から作り直した中身を新しい版として出す・画面で見ていた content_hash を受ける）／
#   revertOpsDisclosure（前の版の中身の新しい版を出す）／addOpsSubprocessor（サブプロセッサを足す・まだ知らせていない同じ名前は入れ直し）。
#   下書きの行は DB に持たない（今の中身が公開中と違う時だけ読む口が先頭に足す）。出す・戻すは全社向けのお知らせを同じ取引で出す。
#   何日前に知らせるかは表 disclosure_settings の値（数を決め打ちにしない）。
#   振る舞いの本体は apps/api/src/features/F12/ops-disclosure/ と 20261228202600_ops_disclosure_base.sql
SCREEN_API = {
    "ops-disclosure": [
        ("GET", "/ops/disclosure", "A86", "disclosure_versions", "getOpsDisclosure", ["subprocessors", "disclosure_settings", "notices"]),
        ("POST", "/ops/disclosure/versions", "A86", "disclosure_versions", "publishOpsDisclosure",
         ["subprocessors", "disclosure_settings", "notices", "ops_audit_events"]),
        ("POST", "/ops/disclosure/versions/:id/revert", "A86", "disclosure_versions", "revertOpsDisclosure", ["notices", "ops_audit_events"]),
        ("POST", "/ops/disclosure/subprocessors", "A86", "subprocessors", "addOpsSubprocessor", ["disclosure_settings", "ops_audit_events"]),
    ],
}

PERMS = {
    "getOpsDisclosure": ("ops:any", "運営の人なら誰でも読む。直せるか（can_edit）はお知らせを持つか（K-2026）", False),
    "publishOpsDisclosure": ("ops:notice", "お知らせを持つ運営の人。出すと全社にお知らせが出る（今ある全社向けのお知らせを出す口と同じ・D-085.3）", False),
    "revertOpsDisclosure": ("ops:notice", "同上。前の版の中身の新しい版を出す", False),
    "addOpsSubprocessor": ("ops:notice", "同上。足した行は次の版を出した時に全社に知らせた事になる（D-085.2）", False),
}

# 体は strict（知らない欄は 422）。content_hash は画面で見ていた下書きの値。戻す口は欄を持たない
INPUTS = {
    "publishOpsDisclosure": ("OpsDisclosurePublishInput", {"content_hash": "string"}),
    "revertOpsDisclosure": ("OpsDisclosureRevertInput", {}),
    "addOpsSubprocessor": ("OpsSubprocessorInput", {"name": "string", "purpose": "string", "region": "string",
                                                    "data_kinds": "string[]", "effective_from": "string"}),
}

REQUIRED_INPUTS = {
    "publishOpsDisclosure": ["content_hash"],
    "addOpsSubprocessor": ["name", "purpose", "region", "data_kinds", "effective_from"],
}

VALUE_RANGES = {
    "publishOpsDisclosure": {"content_hash": {"pattern": "^[0-9a-f]{64}$"}},
    "addOpsSubprocessor": {
        "name": {"minLength": 1, "maxLength": 100},
        "purpose": {"minLength": 1, "maxLength": 200},
        "region": {"minLength": 1, "maxLength": 50},
        "data_kinds": {"items": {"type": "string", "minLength": 1, "maxLength": 100}, "minItems": 1, "maxItems": 20},
        # 形だけ（無い日は DB が断り、口が 422 にする）
        "effective_from": {"pattern": "^\\d{4}-\\d{2}-\\d{2}$"},
    },
}

SUCCESS_STATUS = {"publishOpsDisclosure": 200, "revertOpsDisclosure": 200, "addOpsSubprocessor": 200}

# 4 本とも同じ形。versions は下書きの行（在れば先頭・id null）＋出した版を番号の大きい順：
#   { id, version, state（draft・live・old）, summary, content_hash, generated_at, released_at, noticed_at, released_by_name, reverted_from }（中身 content は入れない）。
#   subprocessors は足した順：{ id, name, purpose, region, data_kinds, effective_from, announced_at }。
#   dpa（K-2063）は今の雛形 { version, file_name, size, checked_on, checked_note, placed_at, placed_by_name, live } か null・dpa_max_bytes は受ける大きさの上限
_DISCLOSURE = {"versions": "array", "has_diff": "boolean", "can_edit": "boolean", "subprocessors": "array",
               "notice_days": "integer", "today": "string", "dpa": "object?", "dpa_max_bytes": "integer"}
RESPONSES = {
    "getOpsDisclosure": ("OpsDisclosure", dict(_DISCLOSURE)),
    "publishOpsDisclosure": ("OpsDisclosure", dict(_DISCLOSURE)),
    "revertOpsDisclosure": ("OpsDisclosure", dict(_DISCLOSURE)),
    "addOpsSubprocessor": ("OpsDisclosure", dict(_DISCLOSURE)),
}

# 読む口は 60/min/user（運営の一覧の口と同じ・K-985・K-987）。書く口は POST の既定のまま
RATES = {
    "getOpsDisclosure": "60/min/user",
}


def _conflict(code, trigger, ears):
    return {"status": 409, "code": code, "body": {"error": "conflict", "code": code}, "errors": [code], "trigger": trigger, "ears_form": ears}


_SAME = _conflict("E-DISC-003", "今の中身（戻す口は戻す先の版）のハッシュが公開中の版と同じ＝差分が無い。欄・details は付けない",
                  "UNWANTED: IF 出そうとした中身が公開中の版と同じなら、Kaname は 409 と E-DISC-003 を返し、版もお知らせも記録も書かない")
ERRORS_4XX = {
    "publishOpsDisclosure": [
        _SAME,
        _conflict("E-DISC-004", "送った content_hash が今の中身のハッシュと違う＝見ていた間に設計かサブプロセッサが変わった。欄・details は付けない",
                  "UNWANTED: IF 送られた content_hash が今の中身のハッシュと違うなら、Kaname は 409 と E-DISC-004 を返し、版もお知らせも記録も書かない"),
        _conflict("E-DISC-006", "公開中の版が在り、まだ知らせていないサブプロセッサに、有効になる日が日本の暦の今日＋知らせる日数より前の行が在る。"
                                "detail は { names }（その名前・足した順）。欄・details は付けない",
                  "UNWANTED: IF 知らせる日数が足りないサブプロセッサが在るなら、Kaname は 409 と E-DISC-006 とその名前を返し、版もお知らせも記録も書かない"),
    ],
    "revertOpsDisclosure": [
        {"status": 404, "code": "NOT_FOUND", "body": {"error": "not_found", "code": "NOT_FOUND"}, "errors": [],
         "trigger": "その id の版が無い・消した。欄・details は付けない",
         "ears_form": "UNWANTED: IF 指した版が無いなら、Kaname は 404 を返し、何も変えない"},
        _conflict("E-DISC-005", "その版がいま公開中（番号が一番大きい）。欄・details は付けない",
                  "UNWANTED: IF 指した版がいま公開中なら、Kaname は 409 と E-DISC-005 を返し、版もお知らせも記録も書かない"),
        dict(_SAME),
    ],
    "addOpsSubprocessor": [
        _conflict("E-DISC-006", "公開中の版が在るのに、有効になる日が日本の暦の今日＋知らせる日数より前。欄・details は付けない",
                  "UNWANTED: IF 公開中の版が在り有効になる日が近すぎるなら、Kaname は 409 と E-DISC-006 を返し、行も記録も書かない"),
        _conflict("E-DISC-007", "同じ名前（前後の空白・全角半角・大文字小文字を除いて同じ）の、もう全社に知らせた行が在る。欄・details は付けない",
                  "UNWANTED: IF 同じ名前のもう知らせたサブプロセッサが在るなら、Kaname は 409 と E-DISC-007 を返し、行も記録も書かない"),
    ],
}
