// 運営：配るもの の、テンプレの中身の見え方（K-2011）。見た目だけ（値は props）。形式に合った形で出す：
//   請求書＝紙の上に 宛先などの升・内訳の表・小計と消費税と合計／メールの文＝件名と文面／会社モデルの定義＝区切りごとの升／表＝表／スライド＝ 1 枚ずつの紙／
//   書類・PDF で文だけの物＝文／上げたファイル＝ファイルの名前（下見ではファイルの中は開かない）。
//   部品は台帳の 1 件と同じ（features/V2/detail.tsx の DetailSection・Facts・Paper）と本体の表（components/k の Table）
import { FileText } from "lucide-react";
import { Table } from "@/components/k";
import { DetailSection, Facts, Paper } from "@/features/V2/detail";
import { Inline, Note, Stack, Text } from "@/features/V2/parts";
import type { InvoiceLine, TemplateBody } from "./template";

const yen = (n: number): string => `¥${n.toLocaleString("ja-JP")}`;
/** 消費税の率（見本の請求書は 10%） */
const TAX = 0.1;

type InvoiceBody = Extract<TemplateBody, { kind: "invoice" }>;

function Invoice({ b }: { b: InvoiceBody }) {
  const sum = b.lines.reduce((acc, l) => acc + l.qty * l.price, 0);
  const tax = Math.round(sum * TAX);
  return (
    <Paper>
      <Stack>
        <Text>
          <b>{b.title}</b>
        </Text>
        <Facts items={b.facts} />
        <Table<InvoiceLine & { id: string }>
          caption="内訳"
          columns={[
            { key: "name", header: "品名", cell: (l) => l.name },
            { key: "qty", header: "数量", num: true, cell: (l) => l.qty },
            { key: "price", header: "単価", num: true, cell: (l) => yen(l.price) },
            { key: "amount", header: "金額", num: true, cell: (l) => yen(l.qty * l.price) },
          ]}
          rows={b.lines.map((l, i) => ({ ...l, id: String(i) }))}
          rowKey={(l) => l.id}
        />
        <Facts
          items={[
            { k: "小計", v: yen(sum) },
            { k: "消費税（10%）", v: yen(tax) },
            { k: "合計（税込）", v: <b>{yen(sum + tax)}</b> },
          ]}
        />
        {b.note ? <Note>{`備考：${b.note}`}</Note> : null}
      </Stack>
    </Paper>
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

/** テンプレの中身 1 つ（選んだ版の物） */
export function TemplatePreview({ body }: { body: TemplateBody }) {
  switch (body.kind) {
    case "invoice":
      return <Invoice b={body} />;
    case "mail":
      return (
        <Paper>
          <Stack>
            <Facts items={[{ k: "件名", v: body.subject }]} />
            {body.paragraphs.map((para) => (
              <Stack key={para} gap="sm">
                {para.split("\n").map((line) => (
                  <Text key={line}>{line}</Text>
                ))}
              </Stack>
            ))}
          </Stack>
        </Paper>
      );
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
                {s.points.map((x) => (
                  <Text key={x}>{`・${x}`}</Text>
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
    case "file":
      return (
        <Paper>
          <Stack gap="sm">
            <Inline>
              <FileText size={16} aria-hidden="true" />
              <b>{body.file}</b>
            </Inline>
            <Note>上げたファイルです。下見では、ファイルの中は開きません（本番では、この場所に中身が出ます）。</Note>
          </Stack>
        </Paper>
      );
  }
}
