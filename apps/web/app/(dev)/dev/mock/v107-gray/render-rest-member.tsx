"use client";
// まだ押せない所の下見（K-2040）：メンバーの 1 人の画面の「使った量」の「詳しく」。本番の部品 MemberPage に見本の値を渡すだけ（口は呼ばない）。
//   押すと開く小窓は K-1963 の案と同じ物（render.tsx の UsageDialog）を受け取って出す
import { useState, type ComponentType } from "react";
import { colorOf } from "@/components/k";
import { MemberPage } from "@/features/F10/member/views";
import type { Theme } from "@/lib/theme";
import { WsFrame } from "../f10/frame";
import { BASE, COMPANY, SCOPES } from "../f10/render-member";

type UsageDialog = ComponentType<{ onOpenChange?: (open: boolean) => void }>;
const toneOf = (id: string) => colorOf(SCOPES.find((s) => s.id === id));

function Member({ theme, Usage }: { theme: Theme; Usage?: UsageDialog }) {
  const [open, setOpen] = useState(false);
  return (
    <WsFrame
      theme={theme}
      active="members"
      tail={BASE.name}
      dialog={Usage && open ? <Usage onOpenChange={setOpen} /> : null}
    >
      <MemberPage
        d={BASE}
        company={COMPANY}
        toneOf={toneOf}
        {...(Usage ? { usage: { line: "5 時間の枠は いま 64%", onOpen: () => setOpen(true) } } : {})}
      />
    </WsFrame>
  );
}

export const memberViews = (Usage: UsageDialog) => ({
  "v107-rest-member-now": ({ theme }: { theme: Theme }) => <Member theme={theme} />,
  "v107-rest-member": ({ theme }: { theme: Theme }) => <Member theme={theme} Usage={Usage} />,
});
