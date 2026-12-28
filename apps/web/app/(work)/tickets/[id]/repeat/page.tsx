// チケットのくり返し（K-2022・道 /tickets/[id]/repeat）。中身は apps/web/features/F4/repeat/repeat-page.tsx
import { TicketRepeatPage } from "@/features/F4/repeat/repeat-page";

export default async function TicketRepeat({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <TicketRepeatPage id={id} />;
}
