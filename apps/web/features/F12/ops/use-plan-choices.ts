"use client";
// 運営の画面のプランの選び肢（K-1936・K-1937）：今あるプラン（足したプランも・listOpsPlans）を値段の安い順に { value: 鍵, label: 名前 }。
//   on のときだけ読む（開いていない小窓・選んでいない届け先では口を呼ばない）。読めない間・読めなかったときは null（呼ぶ側が決まった 3 つを出す）
import { useQuery } from "@tanstack/react-query";
import { call } from "@/lib/api/call";

export interface PlanChoice {
  value: string;
  label: string;
}

export function usePlanChoices(on: boolean, screenId: string): readonly PlanChoice[] | null {
  const q = useQuery({
    queryKey: ["k1936", "plan-choices"],
    queryFn: async (): Promise<PlanChoice[]> => {
      const r = await call("listOpsPlans", { screenId, keepOn401: true });
      if (!r.ok) return [];
      return (r.data as unknown as { plan_key: string; name: string }[]).map((x) => ({
        value: x.plan_key,
        label: x.name,
      }));
    },
    enabled: on,
    retry: false,
    refetchOnWindowFocus: false,
  });
  return q.data && q.data.length > 0 ? q.data : null;
}
