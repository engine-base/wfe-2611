"use client";
// 運営：配るもの の、テンプレの実物の見え方（K-2011・決める人 2026-12-27「テンプレは実物」）。見た目だけ（値は props）。元のファイルから読んだ中身を、形式に合った形で出す：
//   PDF＝ファイルそのものを、ブラウザの PDF の見え方で（紙の形のまま）／メールの文＝件名と文面／会社モデルの定義＝区切りごとの升／表＝表／スライド＝ 1 枚ずつの紙／書類＝段落ごとの文。
//   メールの文は、できあがりの形の上で直せる（onMail を渡した時だけ：件名と文面の行を押して書く。文字の欄を別に出さない）。
//   部品は台帳の 1 件と同じ（features/V2/detail.tsx の DetailSection・Facts・Paper）と本体の表（components/k の Table）
import { useEffect, useState } from "react";
import { Table } from "@/components/k";
import { DetailSection, Facts, Paper } from "@/features/V2/detail";
import { Note, Stack, Text } from "@/features/V2/parts";
import { EditText, linesAfter } from "./item-fields";
import type { TemplateBody } from "./template";
import { blobOf, type TemplateFile } from "./template-file";
import "./ops-catalog.css";

type MailBody = Extract<TemplateBody, { kind: "mail" }>;

/** PDF の実物：ファイルから一時の道を作り、ブラウザの PDF の見え方にそのまま渡す（道は、画面に出た後で作る。閉じたら捨てる） */
function PdfFrame({ file }: { file: TemplateFile }) {
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => {
    const made = URL.createObjectURL(blobOf(file));
    setUrl(made);
    return () => URL.revokeObjectURL(made);
  }, [file]);
  if (!url) return <Note>{`${file.name} を開いています…`}</Note>;
  return (
    <object
      className="k-v2oc-pdf"
      data={`${url}#toolbar=0&navpanes=0&view=FitH`}
      type="application/pdf"
      aria-label={`${file.name} の中身`}
    >
      <Note>この画面で PDF を開けない時は、「取り出す」で手元に取り出して開いてください。</Note>
    </object>
  );
}

function Sheet({ b }: { b: Extract<TemplateBody, { kind: "sheet" }> }) {
  const rows = b.rows.map((cells, i) => ({ id: String(i), cells }));
  return (
    <Table<{ id: string; cells: readonly string[] }>
      caption="表の中身"
      columns={b.head.map((h, i) => ({ key: `c${i}`, header: h, cell: (r) => r.cells[i] ?? "" }))}
      rows={rows}
      rowKey={(r) => r.id}
    />
  );
}

/** メールの文（読むだけ）：件名と、段落ごとの文面 */
function Mail({ b }: { b: MailBody }) {
  return (
    <Paper>
      <Stack>
        <Facts items={[{ k: "件名", v: b.subject }]} />
        {b.paragraphs.map((para, i) => (
          <Stack key={`${i}-${para}`} gap="sm">
            {para.split("\n").map((line, j) => (
              <Text key={`${j}-${line}`}>{line}</Text>
            ))}
          </Stack>
        ))}
      </Stack>
    </Paper>
  );
}

/** メールの文（できあがりの形の上で直す）：件名と文面の行を押して書く。行を空にすると消える・段落の終わりの薄い行に書くと行が増える・いちばん下の薄い行に書くと段落が増える */
function MailEdit({ b, onMail }: { b: MailBody; onMail: (next: MailBody) => void }) {
  const setPara = (at: number, lines: string[]): void => {
    const paragraphs =
      at >= b.paragraphs.length
        ? [...b.paragraphs, lines.join("\n")]
        : b.paragraphs.map((p, i) => (i === at ? lines.join("\n") : p));
    onMail({ ...b, paragraphs: paragraphs.filter((p) => p !== "") });
  };
  return (
    <Paper>
      <Stack>
        <Facts
          items={[
            {
              k: "件名",
              v: (
                <EditText
                  label="件名"
                  value={b.subject}
                  placeholder="件名を書く"
                  onChange={(subject) => onMail({ ...b, subject })}
                />
              ),
            },
          ]}
        />
        {[...b.paragraphs, ""].map((para, i) => {
          const lines = para === "" ? [] : para.split("\n");
          const last = i === b.paragraphs.length;
          return (
            <Stack key={`${i}-${para}`} gap="sm">
              {[...lines, ""].map((line, j) => (
                <Text key={`${j}-${line}`}>
                  <EditText
                    label={last ? "新しい段落" : `${i + 1} 段落目の ${j + 1} 行目`}
                    value={line}
                    placeholder={last ? "段落を足す（押して書く）" : "行を足す"}
                    onChange={(text) => setPara(i, linesAfter(lines, j, text))}
                  />
                </Text>
              ))}
            </Stack>
          );
        })}
      </Stack>
    </Paper>
  );
}

export interface TemplatePreviewProps {
  /** 元のファイル（PDF は、これをそのまま出す） */
  file: TemplateFile;
  /** ファイルから読んだ中身 */
  body: TemplateBody;
  /** メールの文を、この形の上で直した時（渡さなければ読むだけ） */
  onMail?: ((next: MailBody) => void) | undefined;
}

/** テンプレの実物 1 つ（選んだ版の物） */
export function TemplatePreview({ file, body, onMail }: TemplatePreviewProps) {
  switch (body.kind) {
    case "pdf":
      return <PdfFrame file={file} />;
    case "mail":
      return onMail ? <MailEdit b={body} onMail={onMail} /> : <Mail b={body} />;
    case "model":
      return (
        <Stack>
          {body.sections.map((s) => (
            <DetailSection key={s.title} title={s.title}>
              <Facts items={s.items} />
            </DetailSection>
          ))}
        </Stack>
      );
    case "sheet":
      return <Sheet b={body} />;
    case "slides":
      return (
        <Stack>
          {body.slides.map((s, i) => (
            <Paper key={`${i}-${s.title}`}>
              <Stack gap="sm">
                <Note>{`${i + 1} 枚目`}</Note>
                <Text>
                  <b>{s.title}</b>
                </Text>
                {s.points.map((x, j) => (
                  <Text key={`${j}-${x}`}>{`・${x}`}</Text>
                ))}
              </Stack>
            </Paper>
          ))}
        </Stack>
      );
    case "text":
      return (
        <Paper>
          <Stack gap="sm">
            {body.lines.map((line, i) => (
              <Text key={`${i}-${line}`}>{line}</Text>
            ))}
          </Stack>
        </Paper>
      );
  }
}
