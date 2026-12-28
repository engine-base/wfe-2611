"use client";
// 目標 1 本の頁（配分・改訂）の外枠（K-2053）：パンくず・題・読み込み中・読めない時。中身が替わっても題と左のメニューは残す
import type { ReactNode } from "react";
import type { ShellScreen } from "@/features/F4/create-ticket/shell-frames";
import { GoalShell, ReadPage } from "./goal-page";
import type { GoalRead } from "./use-goal-write";

interface Props<T> {
  screen: ShellScreen;
  path: string;
  title: string;
  titleId: string;
  read: GoalRead<T> | undefined;
  children: (data: T) => ReactNode;
}

export function GoalFrame<T>({ screen, path, title, titleId, read, children }: Props<T>) {
  return (
    <GoalShell screen={screen} path={path} crumbs={[{ label: "目標", href: "/goals" }, { label: title }]}>
      <ReadPage read={read} titleId={titleId} title={title}>
        {children}
      </ReadPage>
    </GoalShell>
  );
}
