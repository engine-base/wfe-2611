"use client";
// 会社の管理者と分かっているか（K-2036）。見た目の部品（admin-frame.tsx）は役の口を直接読まず、ここを使う（K801-MK-004）
import { useMyRoles } from "@/lib/auth/role";

/** 管理者の役（設定・記録・つないだ AI の頁と同じ） */
const ADMIN_ROLE = "R1";

/** まだ分からない間（読み中・失敗）は false */
export function useIsAdmin(): boolean {
  const { roles } = useMyRoles();
  return roles?.includes(ADMIN_ROLE) ?? false;
}
