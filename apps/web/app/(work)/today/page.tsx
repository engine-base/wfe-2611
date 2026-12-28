// 前の「今日」の道 /today（K-2037）。チケットの画面の「今日やること」へ送る（古いしおり・知らせのリンクのため）
import { redirect } from "next/navigation";

export default function TodayPage(): never {
  redirect("/tickets?view=today");
}
