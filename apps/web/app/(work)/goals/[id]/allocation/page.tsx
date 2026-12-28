// 目標の配分 /goals/:id/allocation（K-2053・行為 A23）。中身は ./allocation-screen.tsx
import { AllocationScreen } from "./allocation-screen";

export default async function GoalAllocationPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <AllocationScreen id={id} />;
}
