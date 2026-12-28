# K-2053 目標：口が表をそのまま返さない中の表（画面と道具には、目標の答えの中の値として出る）
INTERNAL_TABLES = {
    "goal_entries": "目標に入れた実績の記録。書くのは app の関数（K-2053）だけ。口 getGoalTrend の entries と、目標の実績の数として出る",
    "goal_layer_rules": "層ごとの見せる相手と渡し方の決まり。書くのは app の関数（K-2053）だけ。口 getGoalAllocation の visibility・modes として出る",
    "goal_ai_notes": "自分のAI に頼んだ目標の案。書くのは app の関数（K-2053）だけ。口 listGoals の landing・getGoalRevision の cascade_note と settle_note として出る",
}
