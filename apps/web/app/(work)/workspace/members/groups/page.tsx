"use client";
// グループ（メンバーの中）の道（K-2013）：グループを作る・見る所はメンバーの頁の小窓 1 つなので、この道は /members?add=group へ置き換えで送るだけ。
// push でなく replace：戻るでこの道に戻って、また小窓が開く輪にしない。サーバーの redirect() は使わない：入っていない人は置き場の入れ物が
// /login?next=<この道> へ移す（K-1607）ので、セッションを読み終えてから手元で送る
import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { Loading } from "@/components/k";
import { useSession } from "@/lib/auth";

export default function WorkspaceMemberGroups() {
  const { session, failed } = useSession();
  const router = useRouter();
  useEffect(() => {
    // 入っている・セッションの口が答えられなかった（メンバーの頁が自分の口の失敗の形を出す）時だけ送る。読んでいる間と入っていない時は送らない
    if (session || failed) router.replace("/members?add=group");
  }, [session, failed, router]);
  return <Loading />;
}
