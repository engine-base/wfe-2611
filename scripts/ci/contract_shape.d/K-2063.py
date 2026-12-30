# K-2063 DPA の雛形の口 4 本の契約の形の表に足す分（K-325 の断片）。入力と答えの形は screen_api.d/K-2063.py のまま
REQUIRED_INPUTS = {
    "startOpsDpaUpload": {"name", "content_type", "size"},
    "placeOpsDpaTemplate": {"token", "checked_on", "checked_note"},
}
NO_REQUIRED_INPUTS = {}
PATH_PATTERNS = {}
VALUE_RANGES = {
    "startOpsDpaUpload": {"name": {"pattern": "\\S", "maxLength": 255}, "content_type": {"pattern": "\\S", "maxLength": 255},
                          "size": {"minimum": 1}},
    "placeOpsDpaTemplate": {"token": {"minLength": 1, "maxLength": 200}, "checked_on": {"pattern": "^\\d{4}-\\d{2}-\\d{2}$"},
                            "checked_note": {"pattern": "\\S", "maxLength": 200}},
}
UNEXPRESSIBLE_422 = {}
AGENT_ANSWERS = {}
