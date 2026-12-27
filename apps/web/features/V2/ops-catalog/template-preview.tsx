"use client";
// 運営：配るもの の、テンプレのデザインの見え方（K-2011・決める人 2026-12-27「なんで請求書とかのテンプレが、こんなに画質が悪いの」「デザインとかで作って」）。見た目だけ（値は props）。
//   デザイン（template-design.ts）を、そのまま字と線で出す。画像は使わない＝どの倍率・どの幅でもくっきり見える。
//     紙の書類＝白い紙（A4 縦の形）の上に、題・見出し・文・升・表・枠／メールの文＝白い紙の上に、件名と文面／会社モデルの定義＝紙ではなく、区切りごとの升。
//   差し込む欄〔 〕は、紙の上で欄と分かる色の面で出す。
//   onDesign を渡した時は、紙の上で字を押して直せる（題・見出し・文と枠の行・升の値・表の升／メールの件名と文面）。
//     文と枠は、行を空にすると消える・終わりの薄い行に書くと行が増える。ブロックや表の行を足す・消す・並べ替える所は無い（ファイルから起こし直す）。
//   部品は台帳の 1 件と同じ（features/V2/detail.tsx の DetailSection・Facts）と本体の表（components/k の Table）
import { Fragment } from "react";
import { Table } from "@/components/k";
import { DetailSection, Facts } from "@/features/V2/detail";
import { Stack } from "@/features/V2/parts";
import { EditText, linesAfter } from "./item-fields";
import { slotParts, withBlock } from "./template-design";
import type { DesignBlock, MailDesign, PaperDesign, TemplateDesign } from "./template-design";
import "./ops-catalog.css";

/** 字 1 つ：読むだけなら、差し込む欄に色の面を付けて出す。直せる時は、押すとそのまま書ける欄 */
function Line(p: {
  label: string;
  value: string;
  placeholder?: string;
  onChange?: ((text: string) => void) | undefined;
}) {
  if (p.onChange) {
    return (
      <EditText
        label={p.label}
        value={p.value}
        {...(p.placeholder ? { placeholder: p.placeholder } : {})}
        onChange={p.onChange}
      />
    );
  }
  return (
    <>
      {slotParts(p.value).map((part, i) =>
        part.slot ? (
          <span key={`${i}-${part.text}`} className="k-v2oc-slot">
            {part.text}
          </span>
        ) : (
          <Fragment key={`${i}-${part.text}`}>{part.text}</Fragment>
        ),
      )}
    </>
  );
}

/** 行の並び（文・枠）：直せる時は、終わりに「行を足す」の薄い行 */
function Lines(p: { label: string; lines: readonly string[]; onLines?: ((lines: string[]) => void) | undefined }) {
  const onLines = p.onLines;
  const rows = onLines ? [...p.lines, ""] : p.lines;
  return (
    <>
      {rows.map((line, i) => (
        <p key={`${i}-${line}`}>
          <Line
            label={`${p.label}の ${i + 1} 行目`}
            value={line}
            placeholder="行を足す"
            onChange={onLines ? (text) => onLines(linesAfter(p.lines, i, text)) : undefined}
          />
        </p>
      ))}
    </>
  );
}

type TableBlock = Extract<DesignBlock, { kind: "table" }>;

/** 表：本体の表。数の列は右に寄せる。直せる時は、升を押して書ける。表の名前は読み上げだけ（紙の上には字を出さない） */
function PaperTable({ b, onBlock }: { b: TableBlock; onBlock?: ((next: DesignBlock) => void) | undefined }) {
  const rows = b.rows.map((cells, at) => ({ at, cells }));
  const cellWith = (at: number, col: number, text: string): DesignBlock => ({
    ...b,
    rows: b.rows.map((r, i) => (i === at ? b.head.map((_, j) => (j === col ? text : (r[j] ?? ""))) : r)),
  });
  return (
    <Table<{ at: number; cells: readonly string[] }>
      caption={<span className="sr-only">表</span>}
      columns={b.head.map((h, col) => ({
        key: `c${col}`,
        header: <Line label={`表の見出し ${col + 1}`} value={h} />,
        num: b.nums?.includes(col) ?? false,
        cell: (r) => (
          <Line
            label={`表の ${r.at + 1} 行目の「${h}」`}
            value={r.cells[col] ?? ""}
            onChange={onBlock ? (text) => onBlock(cellWith(r.at, col, text)) : undefined}
          />
        ),
      }))}
      rows={rows}
      rowKey={(r) => String(r.at)}
    />
  );
}

/** 紙の書類のブロック 1 つ */
function Block({ b, onBlock }: { b: DesignBlock; onBlock?: ((next: DesignBlock) => void) | undefined }) {
  switch (b.kind) {
    case "title":
      return (
        <h3 className="k-v2oc-paper-title">
          <Line label="題" value={b.text} onChange={onBlock ? (text) => onBlock({ ...b, text }) : undefined} />
        </h3>
      );
    case "heading":
      return (
        <h4 className="k-v2oc-paper-heading">
          <Line label="見出し" value={b.text} onChange={onBlock ? (text) => onBlock({ ...b, text }) : undefined} />
        </h4>
      );
    case "text":
      return (
        <div className="k-v2oc-paper-text" data-side={b.side}>
          <Lines label="文" lines={b.lines} onLines={onBlock ? (lines) => onBlock({ ...b, lines }) : undefined} />
        </div>
      );
    case "pairs":
      return (
        <dl className="k-v2oc-paper-pairs" data-side={b.side}>
          {b.items.map((x, i) => (
            <div key={`${i}-${x.k}`}>
              <dt>
                <Line label="升の名前" value={x.k} />
              </dt>
              <dd>
                <Line
                  label={`「${x.k}」の値`}
                  value={x.v}
                  onChange={
                    onBlock
                      ? (v) => onBlock({ ...b, items: b.items.map((y, j) => (j === i ? { ...y, v } : y)) })
                      : undefined
                  }
                />
              </dd>
            </div>
          ))}
        </dl>
      );
    case "table":
      return <PaperTable b={b} onBlock={onBlock} />;
    case "box":
      return (
        <section className="k-v2oc-paper-box" aria-label={b.title}>
          <h4 className="k-v2oc-paper-box-title">
            <Line label="枠の題" value={b.title} />
          </h4>
          <Lines
            label={`枠「${b.title}」`}
            lines={b.lines}
            onLines={onBlock ? (lines) => onBlock({ ...b, lines }) : undefined}
          />
        </section>
      );
  }
}

/** 紙の書類：白い紙（A4 縦の形）の上に、ブロックを上から並べる */
function PaperSheet({ d, onDesign }: { d: PaperDesign; onDesign?: ((next: TemplateDesign) => void) | undefined }) {
  return (
    <div className="k-v2oc-paper" data-kind="paper" role="group" aria-label="紙の書類のデザイン">
      {d.blocks.map((b, i) => (
        <Block
          key={`${i}-${b.kind}`}
          b={b}
          onBlock={onDesign ? (next) => onDesign(withBlock(d, i, next)) : undefined}
        />
      ))}
    </div>
  );
}

/** メールの文：白い紙の上に、件名と、段落ごとの文面。直せる時は、段落の終わりの薄い行で行を足し、いちばん下の薄い行で段落を足す */
function MailSheet({ d, onDesign }: { d: MailDesign; onDesign?: ((next: TemplateDesign) => void) | undefined }) {
  const setPara = (at: number, lines: string[]): void => {
    const paragraphs =
      at >= d.paragraphs.length
        ? [...d.paragraphs, lines.join("\n")]
        : d.paragraphs.map((p, i) => (i === at ? lines.join("\n") : p));
    onDesign?.({ ...d, paragraphs: paragraphs.filter((p) => p !== "") });
  };
  const paras = onDesign ? [...d.paragraphs, ""] : d.paragraphs;
  return (
    <div className="k-v2oc-paper" data-kind="mail" role="group" aria-label="メールの文のデザイン">
      <dl className="k-v2oc-paper-pairs">
        <div>
          <dt>件名</dt>
          <dd>
            <Line
              label="件名"
              value={d.subject}
              placeholder="件名を書く"
              onChange={onDesign ? (subject) => onDesign({ ...d, subject }) : undefined}
            />
          </dd>
        </div>
      </dl>
      {paras.map((para, i) => {
        const lines = para === "" ? [] : para.split("\n");
        const added = i === d.paragraphs.length;
        return (
          <div key={`${i}-${para}`} className="k-v2oc-paper-text">
            {added ? (
              <p>
                <Line
                  label="新しい段落"
                  value=""
                  placeholder="段落を足す（押して書く）"
                  onChange={(text) => setPara(i, linesAfter(lines, 0, text))}
                />
              </p>
            ) : (
              <Lines
                label={`${i + 1} 段落目`}
                lines={lines}
                onLines={onDesign ? (next) => setPara(i, next) : undefined}
              />
            )}
          </div>
        );
      })}
    </div>
  );
}

export interface TemplatePreviewProps {
  /** デザイン（正本） */
  design: TemplateDesign;
  /** 紙の上で字を直した時（渡さなければ読むだけ。会社モデルの定義は、ここでは直せない） */
  onDesign?: ((next: TemplateDesign) => void) | undefined;
}

/** テンプレのデザイン 1 つ（選んだ版の物） */
export function TemplatePreview({ design, onDesign }: TemplatePreviewProps) {
  switch (design.kind) {
    case "paper":
      return <PaperSheet d={design} onDesign={onDesign} />;
    case "mail":
      return <MailSheet d={design} onDesign={onDesign} />;
    case "model":
      return (
        <Stack>
          {design.sections.map((s) => (
            <DetailSection key={s.title} title={s.title}>
              <Facts items={s.items} />
            </DetailSection>
          ))}
        </Stack>
      );
  }
}
