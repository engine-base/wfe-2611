"use client";
// 入口（/）。指定が無いときの行き先は D-086：入っていなければ 入る画面、入っていれば チケット（flow.json の入口の行き先・D-125.145）。
// はじめの設定（1〜6）の途中かどうかは見ない：手順の画面は使い始めの流れから外した（D-125.142・D-220.6）。何から始めるかは「はじめにやること」が出す
// 前の道 /today には送らない：チケットの「今日やること」へ送るだけの道（K-2037）。入ってすぐの見え方は「自分に関わるもの」のまま
// ゲスト（role_id requester）はゲストの場所へ送る（K-877・D-155.47）。役割の判定は入口だけ
import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { useSession } from "@/lib/auth/session";
import { GUEST_HOME, GUEST_ROLE, useMyRoleId } from "@/lib/auth/role";
import { FALLBACKS } from "@/lib/nav";
import type { Route } from "next";

export default function Home() {
  const router = useRouter();
  const { session } = useSession();
  const { roleId } = useMyRoleId();
  const isGuest = roleId === GUEST_ROLE;
  useEffect(() => {
    if (session === undefined) return;
    if (session === null) return void router.replace(FALLBACKS.entry.anonymous);
    if (roleId === undefined) return;
    if (isGuest) return void router.replace(GUEST_HOME as Route);
    // 役割を読めない（null）人も、行き止まりにせずチケットへ：見てよいかはチケットの画面が決める
    router.replace(FALLBACKS.entry.signedIn as Route);
  }, [session, roleId, isGuest, router]);
  return (
    <main className="mx-auto max-w-3xl px-4 py-16" data-entry>
      <p className="text-[13.5px] text-[var(--on-sv)]">開いています</p>
    </main>
  );
}
