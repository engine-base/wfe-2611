# K-2018 台帳の形：口が表をそのまま返さない中の表（画面と道具には、台帳の答えと meta の中の値として出る）
INTERNAL_TABLES = {
    "ledger_field_types": "項目の種類の表（key・label・選び肢を持つか・並び）。会社の人は表を読めず、口 listLedgerDefs の meta.field_types として出る",
    "ledger_field_roles": "項目の役の印の表（key・label・合う種類）。会社の人は表を読めず、台帳の答えの項目の role として出る",
    "ledger_limits": "台帳の数の上限の表（全体の既定と会社の行）。書くのは運営だけ。口 listLedgerDefs の meta.limits として出る",
    "ledger_field_fills": "足した項目を過去の 1 件まで埋める頼み。書くのは app の関数（K-2018）だけ。台帳の答えの fills と口 listLedgerFills の答えとして出る",
}
