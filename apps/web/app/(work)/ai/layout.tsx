// 分身の部屋の頁の枠の置き場（K-2046）。中身は apps/web/features/F5/room/room-pages.tsx
import type { ReactNode } from "react";
import { RoomPages } from "@/features/F5/room/room-pages";

export default function RoomLayout({ children }: { children: ReactNode }) {
  return <RoomPages>{children}</RoomPages>;
}
