"use client";
// 仮説と施策 /hypotheses（K-2054）：下絵 v2-hypotheses の部品に、口の値と動きを渡す入れ物。
//   読み込み中・読めない時も題と左のメニューを出したまま（K-2036・K-2046）。見る役でない人（403）には、その訳だけを出す
import { useEffect, useMemo, useState, type ReactNode } from "react";
import { ErrorState, LoadingBody, PageBody, PageHeader } from "@/components/k";
import { PAGE_ERROR } from "@/components/k/error-of";
import { ShellFrame } from "@/features/F4/create-ticket/shell-host";
import type { HypBoard } from "@/features/V2/hypotheses/answer";
import { HypForms } from "@/features/V2/hypotheses/forms";
import { boardViewOf } from "@/features/V2/hypotheses/hyp-shape";
import { NodeOps } from "@/features/V2/hypotheses/ops";
import {
  HypothesesEmptyView,
  HypothesesNoAccessView,
  HypothesesView,
  type HypLive,
} from "@/features/V2/hypotheses/views";
import { getToken } from "@/lib/api/client";
import { SCREEN, useHypotheses, type HypothesesApi } from "./use-hypotheses";

const PATH = "/hypotheses";
const LABEL = "仮説と施策";
const TITLE_ID = "hypotheses-title";

const Titled = ({ children }: { children: ReactNode }) => (
  <PageBody labelledBy={TITLE_ID}>
    <PageHeader id={TITLE_ID} title={LABEL} />
    {children}
  </PageBody>
);

function Board({ api, board }: { api: HypothesesApi; board: HypBoard }) {
  // 最初に選ぶ行は開いた時に 1 回だけ決める（採る・やめるで状態が替わっても、見ている行を動かさない）
  const [first] = useState(() => boardViewOf(board).selectedId);
  const focus = api.created ?? first;
  const view = useMemo(() => boardViewOf(board, focus), [board, focus]);
  const live: HypLive = {
    onAdd: () => api.open({ kind: "hyp" }),
    ...(api.created ? { created: api.created } : {}),
    ...(api.onAsk ? { onAsk: api.onAsk } : {}),
    asking: api.asking,
    ops: (node) => <NodeOps board={board} node={node} busy={api.busy} onOpen={api.open} onStatus={api.setStatus} />,
  };
  return (
    <>
      {board.items.length === 0 ? (
        <HypothesesEmptyView aiName={api.aiName} live={live} />
      ) : (
        <HypothesesView
          tab="tree"
          aiName={api.aiName}
          {...view}
          suggest={api.suggest}
          live={live}
          {...(api.repairHref ? { stoppedRepairHref: api.repairHref } : {})}
        />
      )}
      {api.form ? (
        <HypForms
          board={board}
          form={api.form.of}
          error={api.form.error}
          busy={api.busy}
          onClose={api.close}
          onGo={api.submit}
        />
      ) : null}
    </>
  );
}

function Body() {
  const api = useHypotheses();
  if (!api.read)
    return (
      <Titled>
        <LoadingBody />
      </Titled>
    );
  if (api.read.kind === "failed")
    return api.read.code === PAGE_ERROR.forbidden ? (
      <HypothesesNoAccessView />
    ) : (
      <Titled>
        <ErrorState code={api.read.code} />
      </Titled>
    );
  return <Board api={api} board={api.read.data} />;
}

export function HypothesesScreen() {
  useEffect(() => {
    if (!getToken()) window.location.replace(`/login?next=${encodeURIComponent(PATH)}`);
  }, []);
  return (
    <ShellFrame screen={SCREEN} crumbs={[{ label: LABEL }]}>
      <Body />
    </ShellFrame>
  );
}
