"use client";
// 成果物の「データを見る」（K-2070 の下絵）：成果物のもとになった項目と値を、版ごとに読む小窓。本体の artifact-card.tsx にはまだつながない。
//   読むだけ（直すのは「自分で直す」）。版を選び直すと値が替わり、前の版から変わった値には前の値を添える
import { useState } from "react";
import { Button, Dialog, Empty, KSelect, Loading, NoAccess, Table } from "@/components/k";
import type { DataField, DataVersion } from "./model";
import "@/features/F5/more/more.css";

export type ArtifactDataState =
  { kind: "loading" } | { kind: "failed" } | { kind: "denied" } | { kind: "ready"; versions: readonly DataVersion[] };

interface Props {
  target: string;
  state: ArtifactDataState;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onRetry: () => void;
}

/** 前の版の値（変わった項目だけ。同じ・無い項目は undefined） */
function beforeOf(versions: readonly DataVersion[], now: DataVersion, f: DataField): string | undefined {
  const last = versions.find((v) => v.version === now.version - 1);
  const value = last?.fields.find((x) => x.key === f.key)?.value;
  return value === f.value ? undefined : value;
}

function Versions({ versions }: { versions: readonly DataVersion[] }) {
  const newest = Math.max(...versions.map((v) => v.version));
  const [picked, setPicked] = useState(newest);
  const now = versions.find((v) => v.version === picked);
  if (!now || now.fields.length === 0)
    return (
      <Empty title="項目に分かれたデータはありません">文章だけの成果物です。中身は「大きく見る」で全部読めます</Empty>
    );
  return (
    <div className="k-dialog-stack">
      <KSelect
        label="版"
        name="artifact-version"
        value={String(picked)}
        onChange={(v) => {
          if (v !== null) setPicked(Number(v));
        }}
        options={[...versions]
          .sort((a, b) => b.version - a.version)
          .map((v) => {
            const name = v.version === newest ? `版 ${v.version}（いま）` : `版 ${v.version}`;
            return { value: String(v.version), label: name, look: { kind: "plain" as const, name } };
          })}
      />
      <p className="k-more-detail">
        {now.at} ・ {now.by}
      </p>
      <Table
        caption={`版 ${now.version} のデータ`}
        columns={[
          { key: "label", header: "項目", cell: (f: DataField) => f.label },
          {
            key: "value",
            header: "値",
            cell: (f: DataField) => {
              const before = beforeOf(versions, now, f);
              return (
                <>
                  {f.value}
                  {before === undefined ? null : <span className="k-ap-sub">前の版は {before}</span>}
                </>
              );
            },
          },
        ]}
        rows={[...now.fields]}
        rowKey={(f) => f.key}
      />
    </div>
  );
}

function Body({ state, onRetry }: Pick<Props, "state" | "onRetry">) {
  switch (state.kind) {
    case "loading":
      return <Loading place="flow" label="データを読み込んでいます" />;
    case "failed":
      return (
        <div className="k-state" role="alert">
          <p className="k-state-body">データを読み込めませんでした。もう一度お試しください</p>
          <div className="k-state-actions">
            <Button onClick={onRetry}>もう一度</Button>
          </div>
        </div>
      );
    case "denied":
      return <NoAccess />;
    case "ready":
      return <Versions versions={state.versions} />;
  }
}

export function ArtifactDataDialog({ target, state, open, onOpenChange, onRetry }: Props) {
  return (
    <Dialog title="成果物のデータ" target={target} open={open} onOpenChange={onOpenChange}>
      <i className="k-more-sheetmark" hidden aria-hidden="true" />
      <Body state={state} onRetry={onRetry} />
    </Dialog>
  );
}
