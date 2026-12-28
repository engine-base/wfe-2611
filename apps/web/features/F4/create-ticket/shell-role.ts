"use client";
// 外枠が読んだ役を、頁の中身に渡す（K-2035）。役は外枠の口（getShell）だけが答えるので、頁は同じ口を読み直さずにこれを使う。
//   まだ分からない間（読み中・失敗）は null
import { createContext, useContext } from "react";
import type { RoleId } from "@/lib/nav";

export const ShellRoleContext = createContext<RoleId | null>(null);
export const useShellRole = (): RoleId | null => useContext(ShellRoleContext);
