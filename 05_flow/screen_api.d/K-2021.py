# K-2021 スキル（画面 /ai/skills・行為 A81／運営が配る口・行為 A59・D-200.9）。口 9 本：
#   会社の側 5 本：listMySkills（配られたスキルの一覧）／updateMySkill（自分のAI で使うかを切り替える）／
#     updateWorkspaceSkill（管理者が全員に使わせないを切り替える）／listMySkillRuns（最近使ったチケット）／recordMySkillRun（自分のAI が使ったと残す）
#   運営の側 4 本：listOpsSkills／createOpsSkill（作る・下書き・版 1）／releaseOpsSkill（新しい版を出す）／dealOpsSkill（プランで配る）
#   スキルは配るもの（distributions の kind_id = 'skill'）の 1 種類。種類・プラン・件数の上限はコードに書かない（表の行と運営の入力で決まる）。
#   見える・切り替えられる・残せるは DB の関数の中で確かめる（行に結ぶ決まり perm.row は付けない：配るものの行は運営の会社の物で、
#   会社の人は行の守りの中で読めない）。振る舞いの本体は apps/api/src/features/F5/member-skills/ と 20261228202100_member_skills_use.sql
_DEAL = ["distributions", "distribution_versions"]

SCREEN_API = {
    "skills": [
        ("GET", "/me/skills", "A81", "tenant_distributions", "listMySkills", _DEAL + ["member_skill_uses", "credentials"]),
        ("PATCH", "/me/skills/:id", "A81", "member_skill_uses", "updateMySkill", _DEAL + ["tenant_distributions", "credentials", "audit_events"]),
        ("PATCH", "/workspace/skills/:id", "A81", "tenant_distributions", "updateWorkspaceSkill", _DEAL + ["audit_events"]),
        ("GET", "/me/skills/:id/runs", "A81", "member_skill_runs", "listMySkillRuns", ["tenant_distributions", "tickets"]),
        ("POST", "/me/skills/:id/runs", "A81", "member_skill_runs", "recordMySkillRun", ["tenant_distributions", "member_skill_uses", "tickets", "audit_events"]),
    ],
    "ops-skills": [
        ("GET", "/ops/skills", "A59", "distributions", "listOpsSkills", ["distribution_versions", "tenant_distributions"]),
        ("POST", "/ops/skills", "A59", "distributions", "createOpsSkill", ["distribution_versions", "ops_audit_events"]),
        ("POST", "/ops/skills/:id/versions", "A59", "distributions", "releaseOpsSkill", ["distribution_versions", "ops_audit_events"]),
        ("PUT", "/ops/skills/:id/plans", "A59", "distributions", "dealOpsSkill", ["tenant_distributions", "plans", "ops_audit_events"]),
    ],
}

PERMS = {
    "listMySkills": ("read", "会社のメンバー（閲覧のみの人・ゲストは 403。DB の関数が確かめる）", False),
    "updateMySkill": ("read", "会社のメンバー本人（自分の値だけを変える。閲覧のみの人・ゲストは 403）", False),
    "updateWorkspaceSkill": ("read", "会社の管理者だけ（DB の関数が今の役で確かめる。管理者でなければ 403）", False),
    "listMySkillRuns": ("read", "会社のメンバー本人（本人の記録だけが出る）", False),
    "recordMySkillRun": ("read", "会社のメンバー本人（見えるチケットにだけ残せる。見えなければ 404）", False),
    "listOpsSkills": ("ops:distribute", "配るものを持つ運営の人", False),
    "createOpsSkill": ("ops:distribute", "配るものを持つ運営の人（本人確認の取り直しが要る）", True),
    "releaseOpsSkill": ("ops:distribute", "同上", True),
    "dealOpsSkill": ("ops:distribute", "同上。配るプランの会社に配りを足し、外れた会社の配りを消した印にする", True),
}

_BODY = {"summary": "string", "does": "string", "out": "string", "service": "object?", "change_reason": "string"}
INPUTS = {
    "updateMySkill": ("MySkillUseInput", {"use": "boolean"}),
    "updateWorkspaceSkill": ("WorkspaceSkillOffInput", {"off": "boolean"}),
    "recordMySkillRun": ("MySkillRunInput", {"ticket_id": "uuid", "note": "string"}),
    "createOpsSkill": ("OpsSkillCreateInput", {"key": "string", "name": "string", **_BODY}),
    "releaseOpsSkill": ("OpsSkillReleaseInput", {"name": "string", **_BODY}),
    "dealOpsSkill": ("OpsSkillDealInput", {"plan_ids": "uuid[]", "change_reason": "string"}),
}
REQUIRED_INPUTS = {
    "updateMySkill": ["use"],
    "updateWorkspaceSkill": ["off"],
    "recordMySkillRun": ["ticket_id", "note"],
    "createOpsSkill": ["key", "name", "summary", "does", "out", "change_reason"],
    "releaseOpsSkill": ["summary", "does", "out", "change_reason"],
    "dealOpsSkill": ["plan_ids", "change_reason"],
}
# 字数は入口の守り（スキルの数・プランの数は決めない）。out の 2 つは「外に出る時に承認が要るか」の印で、種類の一覧ではない
_TEXT = {"summary": {"minLength": 1, "maxLength": 200}, "does": {"minLength": 1, "maxLength": 2000},
         "out": {"enum": ["none", "approval"]}, "change_reason": {"minLength": 1, "maxLength": 500}}
_NAME = {"name": {"minLength": 1, "maxLength": 40}}
VALUE_RANGES = {
    "recordMySkillRun": {"note": {"minLength": 1, "maxLength": 200}},
    "createOpsSkill": {"key": {"pattern": "^[a-z][a-z0-9_]{0,39}$"}, **_NAME, **_TEXT},
    "releaseOpsSkill": {**_NAME, **_TEXT},
    "dealOpsSkill": {"change_reason": {"minLength": 1, "maxLength": 500}},
}

# 会社の人が読むスキルの 1 行（鍵ちょうど 11）。service が null＝外部サービスを操作しない。released_at が null＝版の行が無い
_ITEM = ("SkillItem", {"id": "uuid", "key": "string", "name": "string", "summary": "string", "does": "string", "out": "string",
                       "service": "object?", "version": "integer", "released_at": "string?", "in_use": "boolean", "workspace_off": "boolean"})
# 使った記録の 1 行（鍵ちょうど 5）
_RUN = ("SkillRun", {"id": "uuid", "ticket_id": "uuid", "ticket_title": "string", "note": "string", "used_at": "string"})
# 運営が読むスキルの 1 行（鍵ちょうど 12）。state：draft（まだ配っていない）・live（配るプランが在る）・stopped（配るプランを 0 にした）
_OPS = ("OpsSkillRow", {"id": "uuid", "key": "string", "name": "string", "state": "string", "version": "integer", "summary": "string",
                        "does": "string", "out": "string", "service": "object?", "plan_ids": "array", "places": "integer",
                        "last_released_at": "string?"})
RESPONSES = {
    "listMySkills": _ITEM,
    "updateMySkill": _ITEM,
    "updateWorkspaceSkill": _ITEM,
    "listMySkillRuns": _RUN,
    "recordMySkillRun": _RUN,
    "listOpsSkills": _OPS,
    "createOpsSkill": _OPS,
    "releaseOpsSkill": _OPS,
    "dealOpsSkill": _OPS,
}
META = {
    "listMySkills": {"count": "integer", "using": "integer", "can_manage": "boolean"},
    "dealOpsSkill": {"added": "integer", "removed": "integer"},
}
LIST_DETAILS = {
    "listMySkills": {"sort": False, "desc": "取得（tenant_distributions）— 今の会社に配られたスキルの全部（作った順）", "meta": "{ count, using, can_manage }"},
    "listMySkillRuns": {"sort": False, "limit_max": 100, "desc": "取得（member_skill_runs）— 本人がそのスキルを使った、見えるチケットの記録（新しい順・省くと 20 件）"},
    "listOpsSkills": {"sort": False, "desc": "取得（distributions）— 運営が持つスキルの全部（作った順）"},
}

SUCCESS_STATUS = {"updateMySkill": 200, "updateWorkspaceSkill": 200, "recordMySkillRun": 201,
                  "createOpsSkill": 201, "releaseOpsSkill": 201, "dealOpsSkill": 200}

RATES = {
    "listMySkills": "120/min/user",
    "updateMySkill": "60/min/user",
    "updateWorkspaceSkill": "60/min/user",
    "listMySkillRuns": "120/min/user",
    "recordMySkillRun": "120/min/user",
    "listOpsSkills": "60/min/user",
    "createOpsSkill": "60/min/user",
    "releaseOpsSkill": "60/min/user",
    "dealOpsSkill": "60/min/user",
}

_FORBIDDEN = {"status": 403, "code": "FORBIDDEN", "body": {"error": "forbidden", "code": "FORBIDDEN"}, "errors": [],
              "trigger": "閲覧のみの人・ゲスト（全員の切り替えは管理者でない人も）",
              "ears_form": "UNWANTED: IF 自分のAI を持たない人（全員の切り替えは管理者でない人）なら、Kaname は 403 を返し、値も証跡も変えない"}
_GONE = {"status": 404, "code": "NOT_FOUND", "body": {"error": "not_found", "code": "NOT_FOUND"}, "errors": [],
         "trigger": "今の会社に配られたスキルでない（無い・別の会社にだけ配った・配りを消した・スキルでない配るもの）。使った記録は、見えるチケットでない時も同じ",
         "ears_form": "UNWANTED: IF 指したスキル（かチケット）が今の会社の見える物でないなら、Kaname は 404 を返し、在るかを漏らさず何も変えない"}
_OFF = {"status": 409, "code": "E-SKILL-001", "body": {"error": "conflict", "code": "E-SKILL-001"}, "errors": ["E-SKILL-001"],
        "trigger": "管理者が、そのスキルをワークスペースの全員に使わせない設定にしている",
        "ears_form": "UNWANTED: IF そのスキルが全員に使わせないの設定なら、Kaname は 409 と E-SKILL-001 を返し、値も記録も変えない"}
_LOGIN = {"status": 409, "code": "E-SKILL-002", "body": {"error": "conflict", "code": "E-SKILL-002"}, "errors": ["E-SKILL-002"],
          "trigger": "スキルが操作する外部サービスのログイン情報を、本人が使える形で預けていない（無い・失効した・消した・ほかの人の個人の物）",
          "ears_form": "UNWANTED: IF スキルが要るログイン情報を預けていないなら、Kaname は 409 と E-SKILL-002 を返し、値も記録も変えない"}
_HOOK = {"status": 409, "code": "E-SKILL-006", "body": {"error": "conflict", "code": "E-SKILL-006"}, "errors": ["E-SKILL-006"],
         "trigger": "運営のフックで止めてある（実行させない。使った記録は、外に出さない時間の外に出るスキルも）・K-2032",
         "ears_form": "UNWANTED: IF そのスキルを運営のフックが止めているなら、Kaname は 409 と E-SKILL-006 を返し、値も記録も変えない"}
_INVALID = {"status": 422, "code": "VALIDATION_ERROR", "body": {"error": "validation_failed", "details": []}, "errors": [],
            "trigger": "要る欄が無い・型が違う・字数や形が決まりの外・知らない欄（strict）・:id が uuid でない",
            "ears_form": "UNWANTED: IF 入力の形が決まりに合わないなら、Kaname は 422 と欄ごとの理由を返し、何も変えない"}
_DOWN = {"status": 503, "code": "E-PAGE-003", "body": {"error": "dependency", "code": "E-PAGE-003"}, "errors": ["E-PAGE-003"],
         "trigger": "スキルを読み書きする DB の関数が使えない・書けない（1 つの取引なので何も残らない）",
         "ears_form": "UNWANTED: IF スキルを読み書きできないなら、Kaname は 503 と E-PAGE-003 を返し、何も残さない"}
_OPS_GONE = {"status": 404, "code": "NOT_FOUND", "body": {"error": "not_found", "code": "NOT_FOUND"}, "errors": [],
             "trigger": "指した物が運営のスキルでない（無い・消した・ひな形の配るもの）",
             "ears_form": "UNWANTED: IF 指した物が運営のスキルでないなら、Kaname は 404 を返し、版も配りも変えない"}
ERRORS_4XX = {
    "listMySkills": [dict(_FORBIDDEN), dict(_DOWN)],
    "updateMySkill": [dict(_FORBIDDEN), dict(_GONE), dict(_OFF), dict(_LOGIN), dict(_HOOK), dict(_INVALID), dict(_DOWN)],
    "updateWorkspaceSkill": [dict(_FORBIDDEN), dict(_GONE), dict(_INVALID), dict(_DOWN)],
    "listMySkillRuns": [dict(_FORBIDDEN), dict(_GONE), dict(_INVALID), dict(_DOWN)],
    "recordMySkillRun": [
        dict(_FORBIDDEN), dict(_GONE), dict(_OFF), dict(_LOGIN),
        {"status": 409, "code": "E-SKILL-003", "body": {"error": "conflict", "code": "E-SKILL-003"}, "errors": ["E-SKILL-003"],
         "trigger": "本人がそのスキルを「使う」にしていない",
         "ears_form": "UNWANTED: IF 本人がそのスキルを使うにしていないなら、Kaname は 409 と E-SKILL-003 を返し、記録も証跡も足さない"},
        dict(_HOOK), dict(_INVALID), dict(_DOWN),
    ],
    "listOpsSkills": [dict(_DOWN)],
    "createOpsSkill": [
        {"status": 409, "code": "E-SKILL-004", "body": {"error": "conflict", "code": "E-SKILL-004"}, "errors": ["E-SKILL-004"],
         "trigger": "同じ鍵（key）の配るものがもう在る（消した物も数える）",
         "ears_form": "UNWANTED: IF 同じ鍵のスキルが在るなら、Kaname は 409 と E-SKILL-004 を返し、配るものも運営の記録も足さない"},
        dict(_INVALID), dict(_DOWN),
    ],
    "releaseOpsSkill": [
        dict(_OPS_GONE),
        {"status": 409, "code": "E-SKILL-005", "body": {"error": "conflict", "code": "E-SKILL-005"}, "errors": ["E-SKILL-005"],
         "trigger": "名前と中身が今の版と同じ",
         "ears_form": "UNWANTED: IF 名前と中身が今の版と同じなら、Kaname は 409 と E-SKILL-005 を返し、版も運営の記録も足さない"},
        dict(_INVALID), dict(_DOWN),
    ],
    "dealOpsSkill": [dict(_OPS_GONE), dict(_INVALID), dict(_DOWN)],
}

# 列 distributions.name は前からの表で null を許すが、スキルの口は null を返さない（名前が無ければ鍵を返す）
_NAME_NOT_NULL = "DB の関数（app.member_skill_row・app.skill_row_for_ops）が coalesce(name, key) で返し、作る口は空の名前を 422 で断る"
NOT_NULL_ANSWERS = {f"{op}.name": _NAME_NOT_NULL for op in (
    "listMySkills", "updateMySkill", "updateWorkspaceSkill", "listOpsSkills", "createOpsSkill", "releaseOpsSkill", "dealOpsSkill")}
_PLANS_NOT_NULL = "関数 app.ops_skills ほかが coalesce で空の並びにして返す（下書きは空の並び・null を返さない）"
NOT_NULL_ANSWERS.update({f"{op}.plan_ids": _PLANS_NOT_NULL for op in (
    "listOpsSkills", "createOpsSkill", "releaseOpsSkill", "dealOpsSkill")})
