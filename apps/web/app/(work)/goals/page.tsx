// 目標 /goals（K-2053・行為 A22・A54）。中身は ./goals-screen.tsx。?tab= で見方を、?goal= で選ぶ目標を受ける
import { GoalsScreen } from "./goals-screen";

export default async function Goals({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const q = await searchParams;
  return <GoalsScreen tab={q["tab"] ?? null} goal={q["goal"] ?? null} />;
}
