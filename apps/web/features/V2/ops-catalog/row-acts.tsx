"use client";
// 運営：配るもの の、表の行の「直す」のボタン（K-2011）。フックの行とプランの行が同じ物を使う（見た目だけ）
import { Pencil } from "lucide-react";
import { Button } from "@/components/k";

/** 行の「直す」。label＝読み上げの名前（「チーム の名前と値段を直す」） */
export function EditButton({ label, onClick }: { label: string; onClick: () => void }) {
  return (
    <Button size="sm" variant="outlined" icon={<Pencil size={14} />} aria-label={label} onClick={onClick}>
      直す
    </Button>
  );
}
