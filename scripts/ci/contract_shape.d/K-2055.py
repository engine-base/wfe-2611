# K-2055 まとめて変える口（bulkUpdateTickets）の契約の形の表に足す分（K-325 の断片）。値域は 05_flow/screen_api.d/K-2055.py と同じ字の写し
REQUIRED_INPUTS = {"bulkUpdateTickets": {"ticket_ids"}}
_NOT_BLANK = r"[^\s\u0000-\u001f\u007f-\u009f]"
_Y = r"(?:000[1-9]|00[1-9][0-9]|0[1-9][0-9]{2}|[1-9][0-9]{3})"
_LEAP = r"(?:[0-9]{2}(?:0[48]|[2468][048]|[13579][26])|(?:0[48]|[2468][048]|[13579][26])00)"
_DATE = rf"^(?:{_Y}-(?:0[13578]|1[02])-(?:0[1-9]|[12][0-9]|3[01])|{_Y}-(?:0[469]|11)-(?:0[1-9]|[12][0-9]|30)|{_Y}-02-(?:0[1-9]|1[0-9]|2[0-8])|{_LEAP}-02-29)$"
VALUE_RANGES = {
    "bulkUpdateTickets": {"ticket_ids": {"minItems": 1, "maxItems": 50}, "due_on": {"pattern": _DATE}, "reason": {"pattern": _NOT_BLANK}},
}
