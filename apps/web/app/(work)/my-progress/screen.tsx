"use client";
// 自分の目標 /my-progress（K-2054）：下絵 v2-my-progress の部品に、口の値と動きを渡す入れ物。
//   読み込み中・読めない時も題と左のメニューを出したまま（K-2036・K-2046）。閲覧のみ・依頼する人には、渡された案件の進みだけを出す
import { useEffect, useMemo, useState, type ReactNode } from "react";
import { ErrorState, LoadingBody, NoAccess, PageBody, PageHeader } from "@/components/k";
import { PAGE_ERROR } from "@/components/k/error-of";
import { ShellFrame } from "@/features/F4/create-ticket/shell-host";
import { GoalOps, ProgressForms } from "@/features/V2/my-progress/ops";
import { dealsOf, isBare, progressViewOf, type MyProgress } from "@/features/V2/my-progress/progress-shape";
import { MyProgressEmptyView, MyProgressView, MyProgressViewerView } from "@/features/V2/my-progress/views";
import { getToken } from "@/lib/api/client";
import { isBuilt } from "@/lib/built-routes";
import { SCREEN, useMyProgress, type MyProgressApi } from "./use-my-progress";

const PATH = "/my-progress";
const LABEL = "自分の目標";
const TITLE_ID = "my-progress-title";
const EMPTY =
  "目標が配られるか、自主目標を足すと、ここに並びます。配られた分の進み・自主目標・自分のAI への配分を、本人がここで管理します。";
const VIEWER = "閲覧のみです。目標・チケット・金額は見えません。";
const STOPPED = "人が見る・入れる物はそのままです。自分のAI が進める分の実績だけが止まっています。";

const Titled = ({ children }: { children: ReactNode }) => (
  <PageBody labelledBy={TITLE_ID}>
    <PageHeader id={TITLE_ID} title={LABEL} />
    {children}
  </PageBody>
);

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
  if (!api.read)
    return (
      <Titled>
        <LoadingBody />
      </Titled>
    );
  if (api.read.kind === "failed")
    return (
      <Titled>
        {api.read.code === PAGE_ERROR.forbidden ? <NoAccess acts={["/today"]} /> : <ErrorState code={api.read.code} />}
      </Titled>
    );
  const { data } = api.read;
  if (data.view === "shared") return <MyProgressViewerView deals={dealsOf(data)} note={VIEWER} nextLabel="日付" />;
  return <Board api={api} data={data} />;
}

export function MyProgressScreen() {
  useEffect(() => {
    if (!getToken()) window.location.replace(`/login?next=${encodeURIComponent(PATH)}`);
  }, []);
  return (
    <ShellFrame screen={SCREEN} crumbs={[{ label: LABEL }]}>
      <Body />
    </ShellFrame>
  );
}
