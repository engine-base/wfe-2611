"use client";
// スキルの画面（K-2021）の「選んでいるスキル」と「狭い幅でどちらを出すか」を 1 か所で持つ。下絵の入れ物（flow.tsx）と本物の頁の両方が使う。
//   行の題名を押すと、そのスキルを選び、狭い幅は中身の側へ。「一覧へ」で一覧の側へ戻る
import { useState } from "react";

export type SkillsMview = "list" | "detail";

export interface SkillPick {
  selectedId: string | undefined;
  mview: SkillsMview | undefined;
  onSelect: (id: string) => void;
  onBack: () => void;
}

export function usePick(init: { selectedId?: string | undefined; mview?: SkillsMview | undefined }): SkillPick {
  const [selectedId, setSelectedId] = useState(init.selectedId);
  const [mview, setMview] = useState(init.mview);
  return {
    selectedId,
    mview,
    onSelect: (id) => {
      setSelectedId(id);
      setMview("detail");
    },
    onBack: () => setMview("list"),
  };
}
