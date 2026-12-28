"use client";
// メンバーの 1 人の本文を口の答えにつなぐ入れ物（K-1702・T-67）：会社の名前とロゴ・グループの札の色・所属と役割の直し（use-belong.tsx）を部品 MemberPage に渡す。
//   使った量の「詳しく」は小窓（usage-dialog.tsx・K-2057）。値は口 getMember の clone.usage
//   会社のロゴと札の色は、外枠がもう読んだ答え（SHELL_KEY）を見るだけで、ここからは読みに行かない
import { useQuery } from "@tanstack/react-query";
import { useState, type ReactNode } from "react";
import { colorOf, type ColorKey } from "@/components/k/color-of";
import { initialOf } from "@/components/k/tone";
import { ONCE, SHELL_KEY, readShell } from "@/features/F4/create-ticket/ticket-shell";
import { useCompanyLogo, useCompanyName } from "@/features/F10/ws/use-company-name";
import { toDetailData, type MemberAnswer } from "./member-shape";
import { useBelong } from "./use-belong";
import { MemberUsageDialog } from "./usage-dialog";
import { memberUsageOf } from "./usage-shape";
import { SCREEN } from "./use-member";
import { MemberPage, type MemberPageProps } from "./views";

type Props = Omit<MemberPageProps, "d" | "company" | "toneOf" | "belong" | "usage"> & {
  answer: MemberAnswer;
  onNotice: (n: ReactNode | null) => void;
};

/** 左のメニューの札と同じ色（設定で選んだグループの色・無ければ灰） */
function useGroupTone(): (id: string) => ColorKey {
  const shell = useQuery({ queryKey: SHELL_KEY, queryFn: () => readShell(SCREEN), ...ONCE, enabled: false });
  const rows = shell.data?.groups ?? [];
  return (id) => colorOf(rows.find((g) => g.id === id));
}

export function MemberBody({ answer, onNotice, ...page }: Props) {
  const name = useCompanyName();
  const logo = useCompanyLogo();
  const toneOf = useGroupTone();
  const d = toDetailData(answer);
  const usage = memberUsageOf(answer.clone.usage);
  const [usageOpen, setUsageOpen] = useState(false);
  const belong = useBelong({ d, companyName: name, onNotice });
  return (
    <>
      <MemberPage
        {...page}
        d={d}
        company={{ name, initial: logo.coming ? "" : initialOf(name), logoUrl: logo.url }}
        toneOf={toneOf}
        belong={belong.acts}
        usage={{ line: usage.line, onOpen: () => setUsageOpen(true) }}
      />
      {belong.dialogs}
      {usageOpen ? (
        <MemberUsageDialog short={d.short} at={usage.at} view={usage.view} onOpenChange={setUsageOpen} />
      ) : null}
    </>
  );
}
