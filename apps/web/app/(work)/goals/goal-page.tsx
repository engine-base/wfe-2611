"use client";
// 目標まわりの頁（目標・配分・改訂・仮説と施策・自分の目標・ふりかえり）の共通の枠（K-2053・K-2054）。
//   入っていない人はログインへ。読み込み中・読めない時も、題と左のメニューは出したまま（K-2036・K-2046）
import { useEffect, type ComponentProps, type ReactNode } from "react";
import { ErrorState, LoadingBody, NoAccess, PageBody, PageHeader } from "@/components/k";
import { PAGE_ERROR } from "@/components/k/error-of";
import { ShellFrame } from "@/features/F4/create-ticket/shell-host";
import { getToken } from "@/lib/api/client";

interface ShellProps extends Pick<ComponentProps<typeof ShellFrame>, "screen" | "crumbs"> {
  /** この頁の道（ログインの後に戻る先） */
  path: string;
  children: ReactNode;
}

/** 外枠：パンくずと左のメニュー */
export function GoalShell({ screen, crumbs, path, children }: ShellProps) {
  useEffect(() => {
    if (!getToken()) window.location.replace(`/login?next=${encodeURIComponent(path)}`);
  }, [path]);
  return (
    <ShellFrame screen={screen} crumbs={crumbs}>
      {children}
    </ShellFrame>
  );
}

interface TitleProps {
  titleId: string;
  title: string;
  sub?: string;
}

/** 題だけの頁（中身が出せない間） */
export function TitledPage({ titleId, title, sub, children }: TitleProps & { children: ReactNode }) {
  return (
    <PageBody labelledBy={titleId}>
      <PageHeader id={titleId} title={title} sub={sub} />
      {children}
    </PageBody>
  );
}

interface ReadProps<T> extends TitleProps {
  /** 口の答え。undefined と wait は読み込み中 */
  read: { kind: "ok"; data: T } | { kind: "wait" } | { kind: "failed"; code: string } | undefined;
  /** 見る役でない人（403）に出す物 */
  noAccess?: ReactNode;
  children: (data: T) => ReactNode;
}

/** 口の答え → 中身・読み込み中・見る役でない・読めない のどれか */
export function ReadPage<T>({ read, noAccess = <NoAccess />, children, ...title }: ReadProps<T>) {
  if (read?.kind === "ok") return <>{children(read.data)}</>;
  if (read?.kind === "failed" && read.code === PAGE_ERROR.forbidden) return <>{noAccess}</>;
  return (
    <TitledPage {...title}>{read?.kind === "failed" ? <ErrorState code={read.code} /> : <LoadingBody />}</TitledPage>
  );
}
