// 前の答えを残して新しい答えを待つ間の印（K-2046）。見た目の薄さは data-stale（components/k/page.css・K-1398）。
//   staleAttrs：待つ間だけ薄くし、押せなくする（前の行のボタンが、これから出る答えと違う物に効かないように）。タブ・札・期間など選ぶ物には付けない（続けて選び直せる）。
//   StaleNote：読み上げに待ちを伝える 1 行（見える所には出さない）。薄くした箱の外に置く（箱は押せない間、読み上げからも外れる）

/** 待つ間だけ付く属性。偽なら属性ごと出さない（"false" の字で残すと [data-stale] が当たる） */
export interface StaleAttrs {
  "data-stale"?: "";
  "aria-busy"?: true;
  inert?: true;
}
export const staleAttrs = (stale: boolean): StaleAttrs =>
  stale ? { "data-stale": "", "aria-busy": true, inert: true } : {};

export function StaleNote({ on, label }: { on: boolean; label: string }) {
  return (
    <span className="sr-only" role="status">
      {on ? label : ""}
    </span>
  );
}
