# K-2021 スキルの口 9 本の契約の形の表に足す分（K-325 の断片）。入力と答えの形は screen_api.d/K-2021.py のまま
REQUIRED_INPUTS = {
    "updateMySkill": {"use"},   # screen_api.d/K-2021.py の REQUIRED_INPUTS と同じ
    "updateWorkspaceSkill": {"off"},
    "recordMySkillRun": {"ticket_id", "note"},
    "createOpsSkill": {"key", "name", "summary", "does", "out", "change_reason"},
    "releaseOpsSkill": {"summary", "does", "out", "change_reason"},
    "dealOpsSkill": {"plan_ids", "change_reason"},
}
NO_REQUIRED_INPUTS = {}
PATH_PATTERNS = {}
_TEXT = {"summary": {"minLength": 1, "maxLength": 200}, "does": {"minLength": 1, "maxLength": 2000},
         "out": {"enum": ["none", "approval"]}, "change_reason": {"minLength": 1, "maxLength": 500}}
_NAME = {"name": {"minLength": 1, "maxLength": 40}}
VALUE_RANGES = {
    "recordMySkillRun": {"note": {"minLength": 1, "maxLength": 200}},
    "createOpsSkill": {"key": {"pattern": "^[a-z][a-z0-9_]{0,39}$"}, **_NAME, **_TEXT},
    "releaseOpsSkill": {**_NAME, **_TEXT},
    "dealOpsSkill": {"change_reason": {"minLength": 1, "maxLength": 500}},
}
UNEXPRESSIBLE_422: dict = {}
AGENT_ANSWERS = {}
