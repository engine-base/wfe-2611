"use client";
// 運営：開示資料 の下絵の入れ物（K-2012・K-2026）：版の並びと、出せる差分が在るかを持つ。views は描くだけ。口は呼ばない。
//   下書きの行の「出す（全社にお知らせ）」・題の帯の「新しい版を出す」・前の版の行の「この版に戻す」を押すと、確かめの小窓が開く。
//   小窓の「出す（全社にお知らせ）」で、下書き（戻す時はその中身の新しい版）が 公開中 になり（公開中だった版は 前の版 へ）、
//   お知らせの札が送付済みになって知らせが出る。出した後は差分が無いので「新しい版を出す」は押せない形になる。版がまだ無い時は第 1 版が公開中で入る。
//   「サブプロセッサを足す」は小窓で会社・目的・所在・扱うデータ・有効になる日を入れ、足した行は「未通知」で入って差分が在る形になる。
//   「雛形を差し替える／置く」は、入れる口がまだ無いので準備中の形（views）。
//   状態の入口（?state=…）は、最初の値 init と、最初から開いている小窓 open を変えた物
import { useState } from "react";
import { notify } from "@/components/k";
import { PublishConfirm, SubprocessorDialog } from "./dialogs";
import { EMPTY_SUB_FORM, fmtDay, type SubprocessorForm } from "./disclosure-shape";
import {
  OpsDisclosureView,
  type DisclosureVersionRow,
  type OpsDisclosureViewProps,
  type SubprocessorRow,
} from "./views";

/** 版の番号（「第 8 版」→ 8） */
const numberOf = (version: string): number => Number(version.replace(/[^0-9]/g, "")) || 0;

export type DisclosureMockOpen = "publish" | "revert" | "sub";
type Open = { kind: "publish" } | { kind: "revert"; version: string } | { kind: "sub" } | null;

export interface OpsDisclosureFlowProps {
  init: OpsDisclosureViewProps;
  today: string;
  /** 最初から開いている小窓（下絵の状態の入口） */
  open?: DisclosureMockOpen;
  /** 足す小窓の日の欄の min（見本の値） */
  minEffective?: string;
}

export function OpsDisclosureFlow({ init, today, open, minEffective }: OpsDisclosureFlowProps) {
  const [versions, setVersions] = useState<readonly DisclosureVersionRow[]>(init.versions);
  const [hasDiff, setHasDiff] = useState(init.hasDiff);
  const [flow, setFlow] = useState(init.flow);
  const [subs, setSubs] = useState<readonly SubprocessorRow[]>(init.subprocessors);
  const [form, setForm] = useState<SubprocessorForm>(EMPTY_SUB_FORM);
  const firstOld = init.versions.find((v) => v.status === "old");
  const [dialog, setDialog] = useState<Open>(
    open === "publish"
      ? { kind: "publish" }
      : open === "revert" && firstOld
        ? { kind: "revert", version: firstOld.version }
        : open === "sub"
          ? { kind: "sub" }
          : null,
  );

  const next = `第 ${Math.max(0, ...versions.map((v) => numberOf(v.version))) + 1} 版`;
  const draft: DisclosureVersionRow = versions.find((v) => v.status === "draft") ?? {
    version: next,
    generatedAt: today,
    changed: versions.length === 0 ? "設計から作った最初の版" : "サブプロセッサを変えた",
    noticedAt: null,
    status: "draft",
  };
  const reverting = dialog?.kind === "revert" ? versions.find((v) => v.version === dialog.version) : undefined;

  /** 公開中だった版を「前の版」にした並びの頭に、新しく出した版を置く */
  const publish = (row: DisclosureVersionRow): void => {
    const live: DisclosureVersionRow = { ...row, status: "live", noticedAt: `${today} 送付` };
    const rest = versions.filter((v) => v.version !== row.version);
    setVersions([live, ...rest.map((v) => (v.status === "live" ? { ...v, status: "old" as const } : v))]);
    setHasDiff(false);
    setSubs(subs.map((s) => (s.announced === false ? { ...s, noticed: `${today} 通知`, announced: true } : s)));
    setFlow([
      { at: live.generatedAt, who: "自動", what: `設計から${live.version}を作った` },
      { at: today, who: "運営", what: `${live.version}を出した` },
      { at: today, who: "自動", what: "全社にお知らせを送った" },
    ]);
    setDialog(null);
    notify(`${live.version}を出しました`, { description: "全社にお知らせを送りました" });
  };

  const addSub = (): void => {
    setSubs([
      ...subs,
      {
        id: `added-${subs.length + 1}`,
        name: form.name.trim(),
        purpose: form.purpose.trim(),
        place: form.region.trim(),
        data: form.data.trim(),
        since: fmtDay(form.from),
        noticed: "未通知",
        announced: false,
      },
    ]);
    setHasDiff(true);
    setForm(EMPTY_SUB_FORM);
    setDialog(null);
    notify("サブプロセッサを足しました", { description: "新しい版を出すと、全社に知らせます" });
  };

  return (
    <>
      <OpsDisclosureView
        {...init}
        versions={versions}
        hasDiff={hasDiff}
        subprocessors={subs}
        {...(flow ? { flow } : {})}
        onPublish={() => setDialog({ kind: "publish" })}
        onRevert={(version) => setDialog({ kind: "revert", version })}
        onAddSubprocessor={() => setDialog({ kind: "sub" })}
      />
      {dialog?.kind === "publish" ? (
        <PublishConfirm
          title={`${draft.version}を出す`}
          changed={draft.changed}
          onCancel={() => setDialog(null)}
          onSubmit={() => publish(draft)}
        />
      ) : null}
      {dialog?.kind === "revert" && reverting ? (
        <PublishConfirm
          title={`${reverting.version}に戻す`}
          changed={`${reverting.version}の中身（${reverting.changed}）を、${next}として出します`}
          onCancel={() => setDialog(null)}
          onSubmit={() =>
            publish({
              version: next,
              generatedAt: today,
              changed: `${reverting.version}の中身に戻した`,
              noticedAt: null,
              status: "draft",
            })
          }
        />
      ) : null}
      {dialog?.kind === "sub" ? (
        <SubprocessorDialog
          form={form}
          onChange={(key, value) => setForm({ ...form, [key]: value })}
          minEffective={versions.length === 0 ? undefined : minEffective}
          noticeDays={init.noticeDays}
          onCancel={() => setDialog(null)}
          onSubmit={addSub}
        />
      ) : null}
    </>
  );
}
