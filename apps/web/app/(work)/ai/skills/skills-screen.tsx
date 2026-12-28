"use client";
// （名前）のAI › スキル /ai/skills（K-2021）：下絵 v2-skills の部品 SkillsView に、口の値と押した時の動きを渡す入れ物。
//   一覧は開いた時に 1 回読む。行を選ぶと、そのスキルの最近使ったチケットを 1 回読む（同じスキルに戻った時は読まない）。
//   スイッチは押すとその場で送り、答えの行で札と数を替える。絞り込み・検索・選んでいる行は道に出さない（下絵のまま）
import { useEffect } from "react";
import { ErrorState, LoadingBody } from "@/components/k";
import { ShellFrame } from "@/features/F4/create-ticket/shell-host";
import type { RoomExtraTab } from "@/features/F5/room/head";
import { KNOWLEDGE_HREF, ROOM_LINKS } from "@/features/F5/room/room-frame";
import { roomName } from "@/features/F5/room/room-words";
import { useCloneMe } from "@/features/F5/room/use-clone";
import { toSkillView } from "@/features/V2/skills/to-view";
import { usePick } from "@/features/V2/skills/use-pick";
import { SkillsView } from "@/features/V2/skills/views";
import { getToken } from "@/lib/api/client";
import { useSkillRuns } from "./use-skill-runs";
import { useSkills, type SkillsApi } from "./use-skills";

const PATH = "/ai/skills";
const LABEL = "スキル";
const TAB_EXTRA: readonly RoomExtraTab[] = [{ label: LABEL, href: PATH, current: true }];

function Board({ api, aiName }: { api: SkillsApi; aiName: string }) {
  const pick = usePick({ mview: "list" });
  const selected = api.items.find((s) => s.id === pick.selectedId) ?? api.items[0];
  const runs = useSkillRuns(selected?.id);
  const flip = (id: string, send: (id: string, next: boolean) => void, now: (id: string) => boolean): void =>
    send(id, !now(id));
  return (
    <SkillsView
      aiName={aiName}
      skills={api.items.map((s) => toSkillView(s, s.id === selected?.id ? runs.runs : []))}
      {...(selected ? { selectedId: selected.id } : {})}
      {...(api.canManage ? { admin: true } : {})}
      {...(pick.mview ? { mview: pick.mview } : {})}
      backHref={PATH}
      onSelect={pick.onSelect}
      onBack={pick.onBack}
      onUse={(id) => flip(id, api.setUse, (x) => api.items.some((s) => s.id === x && s.in_use && !s.workspace_off))}
      onWsOff={(id) => flip(id, api.setOff, (x) => api.items.some((s) => s.id === x && s.workspace_off))}
      {...(api.busyId ? { busyId: api.busyId } : {})}
      {...(runs.state === "ok" ? {} : { recentState: runs.state })}
      tabLinks={ROOM_LINKS}
      tabExtra={TAB_EXTRA}
      knowledgeHref={KNOWLEDGE_HREF}
    />
  );
}

function Body({ aiName }: { aiName: string }) {
  const api = useSkills(aiName);
  if (api.state === "denied") return <SkillsView aiName={aiName} skills={[]} denied />;
  if (api.state === "loading" || api.state === "error")
    return (
      <SkillsView
        aiName={aiName}
        skills={[]}
        tabLinks={ROOM_LINKS}
        tabExtra={TAB_EXTRA}
        knowledgeHref={KNOWLEDGE_HREF}
        content={
          api.state === "loading" ? <LoadingBody shape="list" /> : <ErrorState code={api.code} acts={[api.reload]} />
        }
      />
    );
  return <Board api={api} aiName={aiName} />;
}

export function SkillsScreen() {
  const me = useCloneMe();
  useEffect(() => {
    if (!getToken()) window.location.replace(`/login?next=${encodeURIComponent(PATH)}`);
  }, []);
  const aiName = roomName(me.isSuccess ? me.data : undefined);
  return (
    <ShellFrame screen="skills" crumbs={[{ label: aiName, href: "/ai" }, { label: LABEL }]}>
      <Body aiName={aiName} />
    </ShellFrame>
  );
}
