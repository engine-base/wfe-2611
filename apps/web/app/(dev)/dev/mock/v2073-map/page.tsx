import Link from "next/link";
import { MOCKS } from "./mocks";

// チケットの地図（K-2073）の下絵の索引。1 行 ＝ 1 つの状態
export default function MockV2073MapIndex() {
  return (
    <main className="k-root k-page" aria-labelledby="mock-v2073-map-title">
      <header className="k-page-head">
        <h1 id="mock-v2073-map-title">チケットの地図</h1>
        <p className="k-desc">今あるチケットと、本文に書かれた順番から描く見え方の下見です。直した矢印は保存しません</p>
      </header>
      <ul>
        {MOCKS.map((m) => (
          <li key={m.id}>
            <Link href={`/dev/mock/v2073-map/${m.id}`}>{m.label}</Link>
          </li>
        ))}
      </ul>
    </main>
  );
}
