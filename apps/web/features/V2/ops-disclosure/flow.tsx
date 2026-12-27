"use client";
// 運営：開示資料 の下絵の入れ物（K-2012）：版の並びと、出せる差分が在るかを持つ。views は描くだけ。
//   下書きの行の「出す（全社にお知らせ）」・題の帯の「新しい版を出す」を押すと、下書きが 公開中 になり（公開中だった版は 前の版 へ）、
//   お知らせの札が送付済みになって知らせが出る。出した後は差分が無いので「新しい版を出す」は押せない形になる。版がまだ無い時は第 1 版が公開中で入る。
//   前の版の行の「この版に戻す」を押すと、その中身の新しい版が 公開中 で一番上に入り、知らせが出る（戻した時も新しい版として全社に知らせる決まり）。
//   「雛形を差し替える／置く」「サブプロセッサを足す」は、入れる小窓がまだ無いので準備中の形（views）。
//   状態の入口（?state=…）は、最初の値 init を変えた物
import { useState } from "react";
import { notify } from "@/components/k";
import { OpsDisclosureView, type DisclosureVersionRow, type OpsDisclosureViewProps } from "./views";

/** 版の番号（「第 8 版」→ 8） */
const numberOf = (version: string): number => Number(version.replace(/[^0-9]/g, "")) || 0;

export function OpsDisclosureFlow({ init, today }: { init: OpsDisclosureViewProps; today: string }) {
  const [versions, setVersions] = useState<readonly DisclosureVersionRow[]>(init.versions);
  const [hasDiff, setHasDiff] = useState(init.hasDiff);
  const [flow, setFlow] = useState(init.flow);

  /** 公開中だった版を「前の版」にした並びの頭に、新しく出した版を置く */
  const publish = (row: DisclosureVersionRow): void => {
    const live: DisclosureVersionRow = { ...row, status: "live", noticedAt: `${today} 送付` };
    const rest = versions.filter((v) => v.version !== row.version);
    setVersions([live, ...rest.map((v) => (v.status === "live" ? { ...v, status: "old" as const } : v))]);
    setHasDiff(false);
    setFlow([
      { at: live.generatedAt, who: "自動", what: `設計から${live.version}を作った` },
      { at: today, who: "運営", what: `${live.version}を出した` },
      { at: today, who: "自動", what: "全社にお知らせを送った" },
    ]);
    notify(`${live.version}を出しました`, { description: "全社にお知らせを送りました" });
  };
  const next = `第 ${Math.max(0, ...versions.map((v) => numberOf(v.version))) + 1} 版`;

  return (
    <OpsDisclosureView
      {...init}
      versions={versions}
      hasDiff={hasDiff}
      flow={flow}
      onPublish={() =>
        publish(
          versions.find((v) => v.status === "draft") ?? {
            version: next,
            generatedAt: today,
            changed: "設計から作った最初の版",
            noticedAt: null,
            status: "draft",
          },
        )
      }
      onRevert={(version) => {
        const old = versions.find((v) => v.version === version);
        if (!old) return;
        publish({
          version: next,
          generatedAt: today,
          changed: `${old.version}の中身に戻した`,
          noticedAt: null,
          status: "draft",
        });
      }}
    />
  );
}
