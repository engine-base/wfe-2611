// 分身の部屋のようす（K-755・ai-activity・/ai）。外枠と頭は layout.tsx（K-2046）、中身は RoomNow（apps/web/features/F5/room/）。
//   承認待ちと同じ (work)＝はじめの設定の門の外（PC がまだでも開ける・D-153.23）
import { RoomNow } from "@/features/F5/room/room-now";

export default function Room() {
  return <RoomNow />;
}
