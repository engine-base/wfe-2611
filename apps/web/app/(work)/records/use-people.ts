"use client";
// 台帳の「メンバー」の項目の選び肢と名前（K-2064・口 listMembers）。要る時だけ読む：足す・直接編集の小窓を開いた時と、担当でない「メンバー」の項目が在る台帳を出す時。
//   覚えの鍵と長さは決まりの物（lib/api/member-names.ts）。使える人だけ（lib/api/usable-members.ts）
import { useQuery } from "@tanstack/react-query";
import { useMemo } from "react";
import type { MemberNames, PersonA } from "@/features/V2/records/answer";
import type { FormPeople } from "@/features/V2/records/record-form";
import { call } from "@/lib/api/call";
import { LEDGER_MEMBER_NAMES_KEY, MEMBER_NAMES_FRESH_MS } from "@/lib/api/member-names";
import { USABLE_MEMBERS_QUERY, usablePeople } from "@/lib/api/usable-members";
import { ONCE } from "./read";

const NOBODY: readonly PersonA[] = [];

export function usePeople(enabled: boolean, screenId: string): { people: FormPeople; names: MemberNames } {
  const q = useQuery({
    queryKey: LEDGER_MEMBER_NAMES_KEY,
    queryFn: async (): Promise<PersonA[]> => {
      const r = await call("listMembers", { query: USABLE_MEMBERS_QUERY, screenId });
      if (!r.ok) throw new Error(r.code);
      return usablePeople(r.data).map((m) => ({ id: m.id, name: m.display_name }));
    },
    enabled,
    ...ONCE,
    staleTime: MEMBER_NAMES_FRESH_MS,
  });
  const { data } = q;
  const names = useMemo(() => (data ? new Map(data.map((m) => [m.id, m.name] as const)) : undefined), [data]);
  return {
    people: {
      list: data ?? NOBODY,
      state: data ? "ok" : q.isError && !q.isFetching ? "failed" : "loading",
      onRetry: () => void q.refetch(),
    },
    names,
  };
}
