"use client";
// ふりかえり /review（K-2054）：下絵 v2-review の部品に、口の値と動きを渡す入れ物。
//   読み込み中・読めない時も題と左のメニューを出したまま（K-2036・K-2046）。見せると決めていない役の人（403）には、その訳だけを出す
import { useEffect, useMemo, type ReactNode } from "react";
import { ErrorState, LoadingBody, PageBody, PageHeader } from "@/components/k";
import { PAGE_ERROR } from "@/components/k/error-of";
import { ShellFrame } from "@/features/F4/create-ticket/shell-host";
import { isBare, periodsOf, shareOf, type ReviewA } from "@/features/V2/review/review-shape";
import { ReviewEmptyView, ReviewNoAccessView, ReviewView } from "@/features/V2/review/views";
import { getToken } from "@/lib/api/client";
import { isBuilt } from "@/lib/built-routes";
import { SCREEN, useReview, type ReviewApi } from "./use-review";

const PATH = "/review";
const LABEL = "ふりかえり";
const TITLE_ID = "review-title";

const Titled = ({ children }: { children: ReactNode }) => (
  <PageBody labelledBy={TITLE_ID}>
    <PageHeader id={TITLE_ID} title={LABEL} />
    {children}
  </PageBody>
);

function Board({ api, data }: { api: ReviewApi; data: ReviewA }) {
  const { aiName, aiStopped } = api;
  const periods = useMemo(() => periodsOf(data, { aiName, aiStopped, built: isBuilt }), [data, aiName, aiStopped]);
  const first = periods[0];
  // 管理者には、まだ 1 つも無い時も「見せる相手」を出す
  if (!first || (isBare(data) && !data.shares)) return <ReviewEmptyView aiName={aiName} seeHypotheses={data.lead} />;
  return (
    <ReviewView
      tab={first.tab}
      aiName={aiName}
      periods={periods}
      onAsk={api.onAsk}
      seeHypotheses={data.lead}
      {...(api.repairHref ? { stoppedRepairHref: api.repairHref } : {})}
      {...(data.shares
        ? {
            share: {
              ...shareOf(data.shares),
              onSave: api.saveShares,
              busy: api.busy,
              ...(api.shareError ? { error: api.shareError } : {}),
            },
          }
        : {})}
    />
  );
}

function Body() {
  const api = useReview();
  if (!api.read)
    return (
      <Titled>
        <LoadingBody />
      </Titled>
    );
  if (api.read.kind === "failed")
    return api.read.code === PAGE_ERROR.forbidden ? (
      <ReviewNoAccessView />
    ) : (
      <Titled>
        <ErrorState code={api.read.code} />
      </Titled>
    );
  return <Board api={api} data={api.read.data} />;
}

export function ReviewScreen() {
  useEffect(() => {
    if (!getToken()) window.location.replace(`/login?next=${encodeURIComponent(PATH)}`);
  }, []);
  return (
    <ShellFrame screen={SCREEN} crumbs={[{ label: LABEL }]}>
      <Body />
    </ShellFrame>
  );
}
