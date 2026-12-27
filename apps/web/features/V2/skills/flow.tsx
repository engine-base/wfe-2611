"use client";
// スキル の下絵の入れ物（K-2006）：選んでいるスキルと、使う・使わせないの切り替えを持つ。views は描くだけ。
//   一覧の題名を押すと右の中身がそのスキルに替わる（狭い幅は中身だけの形になり、「一覧へ」で一覧の側へ戻る）。
//   「使う」の切り替えを押すと 使っている／使っていない が替わり、一覧の札と「今使っているのは N つ」も変わって知らせが出る。
//   管理者の「ワークスペースの全員に使わせない」も同じ。押せない訳が在る切り替え（ログイン情報をまだ預けていない・管理者が止めた）は押せないまま。
//   状態の入口（?state=…）は、最初の値 init を変えた物
import { useState } from "react";
import { notify } from "@/components/k";
import { SkillsView, type SkillView, type SkillsViewProps } from "./views";

export function SkillsFlow({ init }: { init: SkillsViewProps }) {
  const [skills, setSkills] = useState<readonly SkillView[]>(init.skills);
  const [selectedId, setSelectedId] = useState(init.selectedId);
  const [mview, setMview] = useState(init.mview);
  const change = (id: string, next: (s: SkillView) => SkillView, said: (s: SkillView) => string): void => {
    const before = skills.find((s) => s.id === id);
    if (!before) return;
    const after = next(before);
    setSkills(skills.map((s) => (s.id === id ? after : s)));
    notify(said(after));
  };
  return (
    <SkillsView
      {...init}
      skills={skills}
      selectedId={selectedId}
      mview={mview}
      onSelect={(id) => {
        setSelectedId(id);
        setMview("detail");
      }}
      onBack={() => setMview("list")}
      onUse={(id) =>
        change(
          id,
          (s) => ({ ...s, on: !s.on }),
          (s) => `「${s.name}」を${init.aiName}で${s.on ? "使う" : "使わない"}にしました`,
        )
      }
      onWsOff={(id) =>
        change(
          id,
          (s) => ({ ...s, wsOff: !s.wsOff }),
          (s) => `「${s.name}」を、ワークスペースの全員に${s.wsOff ? "使わせない" : "使わせる"}にしました`,
        )
      }
    />
  );
}
