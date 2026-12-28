"use client";
// 入口（/）。指定が無いときの行き先は D-086／D-089：入っていなければ 入る画面、
// 入っていて はじめの設定（1〜6）が途中なら その段へ、通し終わっていれば チケット（flow.json の入口の行き先・D-125.145）。
// 前の道 /today には送らない：チケットの「今日やること」へ送るだけの道（K-2037）。入ってすぐの見え方は「自分に関わるもの」のまま
// 「どこまで進んだか」の判定は lib/onboarding に 1 か所だけ置く（L-008）。
// ゲスト（role_id requester）は、はじめの設定を通らずにゲストの場所へ送る（K-877・D-155.47）。役割の判定は入口だけ
import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { useSession } from "@/lib/auth/session";
import { GUEST_HOME, GUEST_ROLE, useMyRoleId } from "@/lib/auth/role";
import { resumeHref, useSetupStep } from "@/lib/onboarding";
import { FALLBACKS } from "@/lib/nav";
import type { Route } from "next";

export default function Home() {
  const router = useRouter();
  const { session } = useSession();
  const { roleId } = useMyRoleId();
  const isGuest = roleId === GUEST_ROLE;
  // ゲストには はじめの設定が無い：役割が分かるまで進み具合の口を呼ばない（ゲストは社内の口を呼ばない）
  const { step, loading } = useSetupStep(session != null && roleId != null && !isGuest);
  useEffect(() => {
    if (session === undefined) return;
    if (session === null) return void router.replace(FALLBACKS.entry.anonymous);
    if (roleId === undefined) return;
    if (isGuest) return void router.replace(GUEST_HOME as Route);
    if (loading || step === null) return;
    router.replace(resumeHref(step) ?? (FALLBACKS.entry.signedIn as Route));
  }, [session, roleId, isGuest, loading, step, router]);
  return (
    <main className="mx-auto max-w-3xl px-4 py-16" data-entry>
      <p className="text-[13.5px] text-[var(--on-sv)]">開いています</p>
    </main>
  );
}
