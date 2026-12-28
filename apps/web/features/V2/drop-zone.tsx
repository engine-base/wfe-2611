// ファイルを落とす所（K-2000・下絵）。ナレッジの「取り込む」と台帳の「リストを取り込む」の小窓が同じ形で使う（写しを作らない）。
//   onFiles を渡すと、落としたファイルを受け取る（中身は読まない・K-2034）。渡さなければ見た目だけ
//   見た目だけ（口を呼ばない・ファイルは開かない）。押す物（ファイルを選ぶ など）は children で渡す
import { Upload } from "lucide-react";
import type { DragEvent, ReactNode } from "react";
import { Row } from "@/components/k";
import { Note } from "@/features/V2/parts";
import "./drop-zone.css";

export interface DropZoneProps {
  title: string;
  note: string;
  children?: ReactNode;
  /** 落としたファイル */
  onFiles?: ((files: File[]) => void) | undefined;
}

export function DropZone({ title, note, children, onFiles }: DropZoneProps) {
  const drop = onFiles
    ? {
        onDragOver: (e: DragEvent<HTMLDivElement>) => e.preventDefault(),
        onDrop: (e: DragEvent<HTMLDivElement>) => {
          e.preventDefault();
          onFiles([...e.dataTransfer.files]);
        },
      }
    : {};
  return (
    <div className="k-v2drop" {...drop}>
      <Upload size={24} aria-hidden="true" />
      <p className="k-v2drop-title">{title}</p>
      <Note>{note}</Note>
      {children ? <Row>{children}</Row> : null}
    </div>
  );
}
