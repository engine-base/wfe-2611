"use client";
// チケットの詳細を読み込んでいる間の形（Notion の作法の並び・K-1482・PM の決め）。読み終えた詳細（K-1454）と同じ箱に薄い棒を置き、
//   読み終えたときに題名・属性の並びの上端が動かない（跳ねない）ようにする：
//   番号と操作の行はサブヘッダー（SubPage・K-2062）、その下に section.k-nsplit-main ＞ article.k-nticket（題名 .k-ntitle → 属性の並び .k-props → 本文の棒）。
//   右のパネルは外枠が持つので、ここでは描かない
//   読み上げには「読み込んでいます…」を 1 回だけ伝える（棒は読ませない）。口は呼ばない。
//   重い部品（KSelect・やり取り）を読まないよう notion-parts.tsx とは別のファイルにする（頁の道の loading.tsx が先に読む・K-1403）
import { SubPage } from "@/components/k/page";
import { SkelBar as Bar } from "@/components/k/skeleton";
import "@/features/F4/create-ticket/ticket-detail.css";
import "./notion.css";

/** 属性の並びの行の数（下絵の属性の並び：状態・担当者・優先度・種別・期限・開始日・マイルストーン・グループ・PJコード） */
const PROP_ROWS = 9;

export function NotionDetailSkeleton() {
  return (
    <SubPage
      bar={
        <div className="k-ntop k-skel-top">
          <Bar w="chip" />
          <Bar w="short" />
        </div>
      }
    >
      <div className="k-detail" aria-busy="true">
        <section className="k-root k-nsplit-main" aria-label="チケットの詳細">
          <p className="sr-only" role="status">
            読み込んでいます…
          </p>
          <article className="k-nticket k-skel-ticket">
            <div className="k-ntitle k-skel-title">
              <Bar w="wide" />
            </div>
            <div className="k-props k-skel-props">
              {Array.from({ length: PROP_ROWS }, (_, i) => (
                <div key={i} className="k-prop-row">
                  <Bar w="short" />
                  <Bar w="half" />
                </div>
              ))}
            </div>
            <div className="k-skel-block">
              <Bar w="short" />
              <Bar w="full" />
              <Bar w="wide" />
            </div>
            <div className="k-skel-block">
              <Bar w="short" />
              <Bar w="full" />
              <Bar w="half" />
            </div>
          </article>
        </section>
      </div>
    </SubPage>
  );
}
