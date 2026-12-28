"use client";
// スキルを最近使ったチケット（K-2021・口 listMySkillRuns）を、選んだスキルごとに 1 回読む。
//   件数は付けずに呼ぶ（口の既定で読む）。読んだ答えはスキルの id ごとに持ち、同じスキルに戻った時は呼ばない。
//   切り替えの後は読み直さない（切り替えは記録を足さない）。読めない時は error（区画に 1 行出すだけ・知らせは出さない）
import { useQuery } from "@tanstack/react-query";
import { isSkillRun, type SkillRunApi } from "@/features/V2/skills/to-view";
import { call } from "@/lib/api/call";
import { SCREEN } from "./use-skills";

type RunsRead = { ok: true; runs: readonly SkillRunApi[] } | { ok: false };

async function readRuns(id: string): Promise<RunsRead> {
  try {
    const r = await call("listMySkillRuns", { params: { id }, screenId: SCREEN });
    const rows: unknown = r.ok ? r.data : null;
    return Array.isArray(rows) && rows.every(isSkillRun) ? { ok: true, runs: rows } : { ok: false };
  } catch {
    return { ok: false }; // 網が切れた
  }
}

export interface SkillRuns {
  state: "loading" | "ok" | "error";
  runs: readonly SkillRunApi[];
}

const NONE: readonly SkillRunApi[] = [];

export function useSkillRuns(skillId: string | undefined): SkillRuns {
  const q = useQuery({
    queryKey: ["k2021", "skill-runs", skillId ?? ""],
    queryFn: () => readRuns(skillId ?? ""),
    enabled: skillId !== undefined,
    retry: false,
    staleTime: Infinity,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
  });
  if (skillId === undefined) return { state: "ok", runs: NONE };
  if (!q.data) return { state: "loading", runs: NONE };
  return q.data.ok ? { state: "ok", runs: q.data.runs } : { state: "error", runs: NONE };
}
