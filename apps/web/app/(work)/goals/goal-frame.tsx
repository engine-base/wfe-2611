"use client";
// 目標 1 本の頁（配分・改訂）の外枠（K-2053）：パンくず・題・読み込み中・読めない時。中身が替わっても題と左のメニューは残す
import { useEffect, type ReactNode } from "react";
import { ErrorState, LoadingBody, NoAccess, PageBody, PageHeader } from "@/components/k";
import { PAGE_ERROR } from "@/components/k/error-of";
import { ShellFrame } from "@/features/F4/create-ticket/shell-host";
import type { ShellScreen } from "@/features/F4/create-ticket/shell-frames";
import type { GoalRead } from "@/features/V2/goals/use-goal-write";
import { getToken } from "@/lib/api/client";

interface Props<T> {
  screen: ShellScreen;
  path: string;
  title: string;
  titleId: string;
  read: GoalRead<T> | undefined;
  children: (data: T) => ReactNode;
}

export function GoalFrame<T>({ screen, path, title, titleId, read, children }: Props<T>) {
  useEffect(() => {
    if (!getToken()) window.location.replace(`/login?next=${encodeURIComponent(path)}`);
  }, [path]);
  return (
    <ShellFrame screen={screen} crumbs={[{ label: "目標", href: "/goals" }, { label: title }]}>
      {read?.kind === "ok" ? (
        children(read.data)
      ) : read?.kind === "failed" && read.code === PAGE_ERROR.forbidden ? (
        <NoAccess />
      ) : (
        <PageBody labelledBy={titleId}>
          <PageHeader id={titleId} title={title} />
          {read?.kind === "failed" ? <ErrorState code={read.code} /> : <LoadingBody />}
        </PageBody>
      )}
    </ShellFrame>
  );
}
