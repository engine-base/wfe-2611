"use client";
// 続く物も一緒に動かす確かめの下絵の描き手（K-1967）：本番の小窓 MoveImpactDialog に見本の値を渡すだけ（口は呼ばない）
import { useState, type ReactNode } from "react";
import { MoveImpactDialog } from "@/features/F7/gantt/views";

export function Follow(): ReactNode {
  const [follow, setFollow] = useState(true);
  return (
    <main className="k-root k-page" aria-label="続く物も一緒に動かす確かめ">
      <MoveImpactDialog
        open
        ticket={{ number: "EG-126", title: "更新の見積を作る" }}
        from="11/05（木）"
        to="11/08（日）"
        shift="3 日後ろへ"
        parent={{ number: "EG-124", due: "11/15", fits: true }}
        followers={[{ text: "EG-129 契約書の更新版を送る（11/06〜11/09 → 11/10〜11/13）" }]}
        followLabel="あとに続くものも 4 日後ろへ動かす"
        followNote="その先に続くものも一緒に動きます。完了したものと期限の無いものは動きません"
        followChecked={follow}
        onFollow={setFollow}
        weekend={{ checked: true, note: "11/08（日）→ 11/09（月）になる" }}
        owner="鈴木"
        reason="先方の確認待ちで後ろへ"
        confirmDate="11/09"
      />
    </main>
  );
}
