"use client";
// 下絵の外枠（K-2062）。本番の外枠（components/k の Shell）に、本番（shell-ai.tsx）と同じ条件で AI の右のパネルを渡す。
//   開け閉めは本番と同じ覚えに従う（ここで決めない）。中の会話は見本の相手で、口は呼ばない
import { Shell, type ShellAi, type ShellProps } from "@/components/k";
import { AiTalk } from "@/components/k/talk";
import { canTalk } from "@/features/F4/create-ticket/shell-ai";
import { caseOf, placeOf } from "../v107-gray/talk-cases";
import { useTalkSim } from "../v107-gray/talk-sim";

const PLACE = placeOf("room");
const CASE = caseOf("ready");

export interface MockShellProps extends ShellProps {
  /** この下絵の本文が会話そのものか（本番の /ai/talk・/ai/thread）。無ければ画面の id で決める */
  here?: boolean;
}

function useMockAi(role: ShellProps["role"], member: string, here: boolean): ShellAi | undefined {
  const sim = useTalkSim(PLACE, CASE);
  if (!canTalk(role)) return undefined;
  const name = `${member || "あなた"}のAI`;
  return {
    name,
    here,
    href: "/ai/talk",
    onNew: sim.clear,
    body: here ? null : (
      <AiTalk
        port={sim.port}
        tools={sim.tools}
        label={`${name} に話す`}
        placeholder={`${name} に話す`}
        start={PLACE.start}
      />
    ),
  };
}

export function MockShell({ here, ai, ...rest }: MockShellProps) {
  const own = useMockAi(rest.role, rest.member.name, here ?? rest.screen === "clone-chat");
  const shown = ai ?? own;
  return <Shell {...rest} {...(shown ? { ai: shown } : {})} />;
}
