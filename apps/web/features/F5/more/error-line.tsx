// 小窓の中の誤りの 1 行（赤い字・出たら読み上げる）。字が無ければ何も出さない
export function ErrorLine({ text }: { text: string | null }) {
  return text ? (
    <p className="k-err" role="alert">
      {text}
    </p>
  ) : null;
}
