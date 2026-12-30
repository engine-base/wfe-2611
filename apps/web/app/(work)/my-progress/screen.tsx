"use client";
// 自分の目標 /my-progress（K-2054）：下絵 v2-my-progress の部品に、口の値と動きを渡す入れ物。
//   読み込み中・読めない時も題と左のメニューを出したまま（K-2036・K-2046）。閲覧のみ・依頼する人には、渡された案件の進みだけを出す
import { useMemo, useState } from "react";
import { NoAccess } from "@/components/k";
import { GoalOps, ProgressForms } from "@/features/V2/my-progress/ops";
import { dealsOf, isBare, progressViewOf, type MyProgress } from "@/features/V2/my-progress/progress-shape";
import { MyProgressEmptyView, MyProgressView, MyProgressViewerView } from "@/features/V2/my-progress/views";
import { isBuilt } from "@/lib/built-routes";
import { GoalShell, ReadPage, TitledPage } from "../goals/goal-page";
import { SCREEN, useMyProgress, type MyProgressApi } from "./use-my-progress";

const PATH = "/my-progress";
const LABEL = "自分の目標";
const TITLE_ID = "my-progress-title";
const EMPTY =
  "目標が配られるか、自主目標を足すと、ここに並びます。配られた分の進み・自主目標・自分のAI への配分を、本人がここで管理します。";
const VIEWER = "閲覧のみです。目標・チケット・金額は見えません。";
const STOPPED = "人が見る・入れる物はそのままです。自分のAI が進める分の実績だけが止まっています。";

function Board({ api, data }: { api: MyProgressApi; data: MyProgress }) {
  // 最初に選ぶ行は開いた時に 1 回だけ決める（読み直しても、見ている行を動かさない）
  const [first] = useState(() => progressViewOf(data, { built: isBuilt }).selectedId);
  const focus = api.created ?? first;
  const view = useMemo(() => progressViewOf(data, { built: isBuilt, focus }), [data, focus]);
  const add = () => api.open({ kind: "goal" });
  return (
    <>
      {isBare(data) ? (
        <MyProgressEmptyView body={EMPTY} onAdd={add} />
      ) : (
        <MyProgressView
          {...view}
          live={{
            onAdd: add,
            ...(api.created ? { created: api.created } : {}),
            ops: (node) => (
              <GoalOps
                node={node}
                goals={data.goals}
                busy={api.busy}
                canRevise={isBuilt("/goals/:id/edit")}
                onOpen={api.open}
                onAgree={api.agree}
              />
            ),
          }}
          {...(api.repairHref
            ? { stopped: { text: STOPPED, link: { label: "止まっているものを直す", href: api.repairHref } } }
            : {})}
        />
      )}
      {api.form ? (
        <ProgressForms
          form={api.form.of}
          error={api.form.error}
          busy={api.busy}
          today={data.today}
          onClose={api.close}
          onGo={api.submit}
        />
      ) : null}
    </>
  );
}

function Body() {
  const api = useMyProgress();
  const noAccess = (
    <TitledPage titleId={TITLE_ID} title={LABEL}>
      <NoAccess acts={[null, "/today"]} />
    </TitledPage>
  );
  return (
    <ReadPage read={api.read} titleId={TITLE_ID} title={LABEL} noAccess={noAccess}>
      {(data) =>
        data.view === "shared" ? (
          <MyProgressViewerView deals={dealsOf(data)} note={VIEWER} nextLabel="日付" />
        ) : (
          <Board api={api} data={data} />
        )
      }
    </ReadPage>
  );
}

export function MyProgressScreen() {
  return (
    <GoalShell screen={SCREEN} path={PATH} crumbs={[{ label: LABEL }]}>
      <Body />
    </GoalShell>
  );
}
