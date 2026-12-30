"use client";
// CSV を 1 つ入れる所（落とす・選ぶ・選び直す）。台帳の「リストを取り込む」とチケットの「CSV で取り込む」の 1 段目が同じ物を使う（K-2067）。
//   中身は読まない。受けたファイルを onFile に渡すだけ（読むのは csv-read.ts）
import { useRef } from "react";
import { Button } from "@/components/k";
import { DropZone } from "./drop-zone";

export interface CsvFileProps {
  title: string;
  note: string;
  /** 目に見えない選ぶ欄の、読み上げの名前 */
  inputLabel: string;
  picked: boolean;
  onFile: (file: File) => void;
}

export function CsvFile({ title, note, inputLabel, picked, onFile }: CsvFileProps) {
  const input = useRef<HTMLInputElement>(null);
  return (
    <DropZone
      title={title}
      note={note}
      onFiles={(files) => {
        if (files[0]) onFile(files[0]);
      }}
    >
      <input
        ref={input}
        type="file"
        hidden
        aria-label={inputLabel}
        accept=".csv,text/csv"
        onChange={(e) => {
          const file = e.target.files?.[0];
          e.target.value = "";
          if (file) onFile(file);
        }}
      />
      <Button {...(picked ? { variant: "outlined" as const } : {})} onClick={() => input.current?.click()}>
        {picked ? "選び直す" : "ファイルを選ぶ"}
      </Button>
    </DropZone>
  );
}
