"use client";
// 運営：配るもの の下絵の入れ物（K-2011）。押した結果（タブ・開いたスキル・小窓）を持ち、OpsCatalogView に値と口を渡すだけ。
//   状態 key ごとの入口（?state=…）は、この入れ物の最初の値を変えた物。口は呼ばない（保存・配るは小窓を閉じるだけ）
import { useState } from "react";
import type { HookDraft } from "./hooks";
import { OpsCatalogView, type CatalogTab, type OpsCatalogViewProps, type ReleaseDraft } from "./views";

export interface OpsCatalogHostProps extends OpsCatalogViewProps {
  /** 「フックを足す」を押した時に開く小窓の最初の中身 */
  hookDraft?: HookDraft | null;
}

export function OpsCatalogHost(p: OpsCatalogHostProps) {
  const [tab, setTab] = useState<CatalogTab>(p.tab);
  const [opened, setOpened] = useState<string | null>(p.openAbility ?? null);
  const [hookNew, setHookNew] = useState<HookDraft | null>(p.hookNew ?? null);
  const [release, setRelease] = useState<ReleaseDraft | null>(p.release ?? null);
  return (
    <OpsCatalogView
      {...p}
      tab={tab}
      onTab={setTab}
      openAbility={opened}
      onOpen={setOpened}
      onOpenClose={() => setOpened(null)}
      hookNew={hookNew}
      onCreate={(t) => {
        if (t === "hooks" && p.hookDraft) setHookNew(p.hookDraft);
      }}
      onHookNewSave={() => setHookNew(null)}
      onHookNewClose={() => setHookNew(null)}
      release={release}
      onReleaseConfirm={() => setRelease(null)}
      onReleaseClose={() => setRelease(null)}
    />
  );
}
