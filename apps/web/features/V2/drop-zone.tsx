// ファイルを落とす所（K-2000・下絵）。ナレッジの「取り込む」と台帳の「リストを取り込む」の小窓が同じ形で使う（写しを作らない）。
//   見た目だけ（口を呼ばない・ファイルは開かない）。押す物（ファイルを選ぶ など）は children で渡す
import { Upload } from "lucide-react";
import type { ReactNode } from "react";
import { Row } from "@/components/k";
import { Note } from "@/features/V2/parts";
import "./drop-zone.css";

export function DropZone({ title, note, children }: { title: string; note: string; children?: ReactNode }) {
  return (
    <div className="k-v2drop">
      <Upload size={24} aria-hidden="true" />
      <p className="k-v2drop-title">{title}</p>
      <Note>{note}</Note>
      {children ? <Row>{children}</Row> : null}
    </div>
  );
}
