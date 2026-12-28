// 目標を改訂する /goals/:id/edit（K-2053・行為 A29・A52）。中身は ./edit-screen.tsx
import { EditScreen } from "./edit-screen";

export default async function GoalEditPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <EditScreen id={id} />;
}
