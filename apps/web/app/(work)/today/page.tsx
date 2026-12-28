// 前の「今日」の道 /today（K-2017）。「今日」はタスクにまとめたので、/tasks へ送る（着いた先で知らせを 1 つ出す）
import { redirect } from "next/navigation";

export default function TodayPage() {
  redirect("/tasks?from=today");
}
