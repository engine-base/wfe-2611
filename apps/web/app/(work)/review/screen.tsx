"use client";
// ふりかえり /review（K-2054）：下絵 v2-review の部品に、口の値と動きを渡す入れ物。
//   読み込み中・読めない時も題と左のメニューを出したまま（K-2036・K-2046）。見せると決めていない役の人（403）には、その訳だけを出す
import { useMemo } from "react";
import { isBare, periodsOf, shareOf, type ReviewA } from "@/features/V2/review/review-shape";
import { ReviewEmptyView, ReviewNoAccessView, ReviewView } from "@/features/V2/review/views";
import { isBuilt } from "@/lib/built-routes";
import { GoalShell, ReadPage } from "../goals/goal-page";
import { SCREEN, useReview, type ReviewApi } from "./use-review";

const PATH = "/review";
const LABEL = "ふりかえり";
const TITLE_ID = "review-title";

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
  return (
    <ReadPage read={api.read} titleId={TITLE_ID} title={LABEL} noAccess={<ReviewNoAccessView />}>
      {(data) => <Board api={api} data={data} />}
    </ReadPage>
  );
}

export function ReviewScreen() {
  return (
    <GoalShell screen={SCREEN} path={PATH} crumbs={[{ label: LABEL }]}>
      <Body />
    </GoalShell>
  );
}
