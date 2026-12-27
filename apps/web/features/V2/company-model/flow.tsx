"use client";
// 会社モデル の下絵の入れ物（K-2003）：テンプレの行の「保存する」を押すと、保存した知らせが出る。views は描くだけ。
//   区画のタブ（全体・版の履歴・テンプレ）と表の探す欄は views の中で替わる。中身ごとの「…を見る」は、本体の道か、その画面の下絵の道へ移る（sample.ts）。
//   状態の入口（?state=…）は、最初の値 init を変えた物
import { notify } from "@/components/k";
import { CompanyModelView, type CompanyModelViewProps } from "./views";

export function CompanyModelFlow({ init }: { init: CompanyModelViewProps }) {
  return (
    <CompanyModelView
      {...init}
      onSaveTemplate={(id) => {
        const row = init.templates.find((t) => t.id === id);
        notify(`${row?.name ?? "いまの定義"} をテンプレとして保存しました`);
      }}
    />
  );
}
