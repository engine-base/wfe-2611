# K-2069 グループの一覧の既定の見え方の口の契約の形の表に足す分（K-325 の断片）。値域は 05_flow/screen_api.d/K-2069.py と同じ字の写し
REQUIRED_INPUTS = {"setScopeListView": {"on"}, "editTicketArtifact": {"text", "version"}}
VALUE_RANGES = {
    "setScopeListView": {
        "group_by": {"enum": ["family", "stage", "assignee", "none"]},
        "density": {"enum": ["normal", "tight"]},
        "sort": {"enum": ["due_on", "start_on", "updated_at", "created_at"]},
        "columns": {"maxItems": 50, "items": {"type": "string", "pattern": "^[a-z_]{1,40}$"}},
    },
    "editTicketArtifact": {
        "text": {"pattern": "\\S"},
        "version": {"minimum": 1},
    },
}
