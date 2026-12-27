"use client";
// 台帳 の下絵の入れ物（K-2004）：いま見ている台帳と、自分のAI の案を配ったかを持つ。views は描くだけ。
//   「台帳を切り替える」の箱で台帳を選ぶと、その台帳（案件・制作の進み・請求）の中身に替わる。見本の無い台帳（問い合わせ）は選べない形。
//   カード・行の題を押すと台帳の 1 件の下絵へ、「台帳の形を変える」は台帳の形の下絵へ、「まとめて取り込む」は取り込みの下絵へ移る。
//   止まっているものの案の「配る」「私がやる」を押すと、案の箱が消えて知らせが出る。
//   見え方（カンバン／リスト）・絞り込みの札・探す欄は views の中で替わる。状態の入口（?state=…）は、最初の値 init を変えた物
import { useState } from "react";
import { notify } from "@/components/k";
import { mockHref } from "@/features/V2/soon";
import { RecordsView, type RecordsViewProps } from "./views";

export function RecordsFlow({
  init,
  others,
}: {
  init: RecordsViewProps;
  /** 切り替えられる、ほかの台帳の中身（init と同じ台帳は使わない） */
  others: readonly RecordsViewProps[];
}) {
  const [cur, setCur] = useState<RecordsViewProps>(init);
  const [dealt, setDealt] = useState(false);
  const pool = [init, ...others.filter((o) => o.ledgerId !== init.ledgerId)];
  const off = (init.ledgerSets ?? [])
    .flatMap((s) => s.ledgers.map((l) => l.id))
    .filter((id) => !pool.some((x) => x.ledgerId === id));
  const done = (title: string): void => {
    setDealt(true);
    notify(title);
  };
  const { stuckAdvice, ...rest } = cur;
  return (
    <RecordsView
      key={cur.ledgerId ?? "one"}
      {...rest}
      {...(stuckAdvice && !dealt ? { stuckAdvice } : {})}
      switchOpen={cur === init && (init.switchOpen ?? false)}
      recordHref={() => mockHref("record-detail")}
      ledgerDefHref={mockHref("ledger-def")}
      importHref={mockHref("import")}
      ledgerOff={off}
      onSwitch={(id) => {
        const next = pool.find((x) => x.ledgerId === id);
        // 選び直した台帳は、箱を閉じた形で出す（最初の値の「箱を開いた形」は引き継がない）
        if (next) setCur(next === init ? { ...init, switchOpen: false } : next);
      }}
      onDeal={() => done(`${stuckAdvice?.ai ?? "自分のAI"}の案のとおりに配りました`)}
      onSelf={() => done("あなたのタスクに入れました")}
    />
  );
}
