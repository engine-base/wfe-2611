// 台帳の 1 件 /records/:id（K-2019）。中身は ./record-detail-screen.tsx
import { RecordDetailScreen } from "./record-detail-screen";

export default async function LedgerRecord({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <RecordDetailScreen id={id} />;
}
