# K-2034 ナレッジのアップロードの口 3 本の契約の形の表に足す分（K-325 の断片）。入力と答えの形は screen_api.d/K-2034.py のまま
REQUIRED_INPUTS = {
    "uploadKnowledgeFile": {"shelf", "name", "content_type", "size"},
}
NO_REQUIRED_INPUTS = {
    "submitKnowledgeUploadResult": "result・failed・mismatch のちょうど 1 つ（INPUT_RULES の oneOf）",
}
PATH_PATTERNS = {}
VALUE_RANGES = {
    "uploadKnowledgeFile": {"shelf": {"enum": ["company", "group", "me"]}, "name": {"pattern": "\\S", "maxLength": 255},
                            "content_type": {"pattern": "\\S", "maxLength": 255}, "size": {"minimum": 1}},
    "submitKnowledgeUploadResult": {"failed": {"maxLength": 400}},
}
UNEXPRESSIBLE_422: dict = {}
AGENT_ANSWERS = {}
