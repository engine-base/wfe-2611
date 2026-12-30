// 一覧（全部・グループ）の並べ方（K-473 の既定：一覧は更新が新しい順）。画面の選びとグループの既定の見え方（K-2069）が同じ表を読む
export const ALL_SORTS = [
  { value: "due_on", label: "期限の近い順" },
  { value: "start_on", label: "開始日の近い順" },
  { value: "updated_at", label: "更新が新しい順" },
  { value: "created_at", label: "作った順" },
] as const;
export const ALL_SORT_DEFAULT = "updated_at";
