// 概要の右の列の箱（見出しと中身）。状態・残りの量・マイルストーン・分類ごと が同じ形を使う
import type { ReactNode } from "react";

export function Box({
  id,
  title,
  aside,
  children,
}: {
  id: string;
  title: string;
  aside?: ReactNode;
  children: ReactNode;
}) {
  return (
    <section className="k-f7-overview-box" aria-labelledby={id}>
      <h2 id={id} className="k-f7-overview-box-title">
        {title}
        {aside ? <span className="k-f7-overview-box-aside">{aside}</span> : null}
      </h2>
      {children}
    </section>
  );
}
