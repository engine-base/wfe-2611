"use client";
// 「台帳を足す」小窓のグループの選び肢（K-2064・口 listScopes）。小窓を開いた時に読む。
//   会社のいちばん上のグループ（上が空）は出さない：それは「会社の全部で使う台帳」として小窓が別に出す。
//   そのグループに足してよいかは口が決める（断られたら小窓の中に文を出す）
import { useQuery } from "@tanstack/react-query";
import { colorOf } from "@/components/k/color-of";
import { scopesOf, type ScopeRow } from "@/features/F10/members/use-scopes";
import type { LedgerGroup } from "@/features/V2/records/ledgers";
import { call } from "@/lib/api/call";
import { ONCE } from "@/lib/api/once";
import { SCREEN } from "./use-ledger-defs";

export interface GroupChoices {
  groups: readonly LedgerGroup[];
  state: "loading" | "ok" | "failed";
  retry: () => void;
}

export function useGroupChoices(open: boolean): GroupChoices {
  const q = useQuery({
    queryKey: ["k2064", "ledger-groups"],
    queryFn: async (): Promise<LedgerGroup[]> => {
      const r = await call("listScopes", { screenId: SCREEN });
      if (!r.ok) throw new Error(r.code);
      return scopesOf(r.data as unknown as Partial<ScopeRow>[])
        .filter((s) => s.parent_id !== null)
        .map((s) => ({ id: s.id, name: s.name, color: colorOf({ color_key: s.color }) }));
    },
    enabled: open,
    ...ONCE,
    staleTime: 0,
  });
  return {
    groups: q.data ?? [],
    state: q.data !== undefined ? "ok" : q.isError && !q.isFetching ? "failed" : "loading",
    retry: () => void q.refetch(),
  };
}
