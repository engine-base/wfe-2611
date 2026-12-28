"use client";
// アプリの中の別の画面へ移るリンク（K-2046）：頁を丸ごと読み直さずに移る（生の <a> で移ると、左のメニュー・題・タブまで全部消えて描き直される）。
//   丸ごと読み直していた時と同じに、移った先の画面は新しく読む：手元の答えに古い印を付けておき、移った先が使う物だけがその画面で読まれる。
//   チケットの 1 件へは features/F5/approve-complete/ticket-link.tsx（そのチケットの前の答えも捨てる）を使う。
//   別の窓で開く（⌘・中のボタン）は Link がブラウザに任せるので、何もしない
import { QueryClientContext } from "@tanstack/react-query";
import type { Route } from "next";
import Link from "next/link";
import { useContext, type ReactNode } from "react";
import type { ButtonVariant } from "./button";

interface Props {
  href: string;
  /** 既定は本文の中のリンクの形（TextLink と同じ） */
  className?: string;
  /** ボタンの形で出す（部品 Button と同じ字と大きさ・K-2053）。渡すと className は見ない */
  button?: { variant: ButtonVariant; size?: "md" | "sm" | "lg" };
  children: ReactNode;
}

export function AppLink({ href, className = "k-link", button, children }: Props) {
  // 口の答えを持たない所（字だけの見本・サーバーで描く字）でもリンクは出す
  const qc = useContext(QueryClientContext);
  return (
    <Link
      className={button ? "k-btn" : className}
      {...(button ? { "data-variant": button.variant, "data-size": button.size ?? "md" } : {})}
      href={href as Route}
      prefetch={false}
      onNavigate={() => void qc?.invalidateQueries({ refetchType: "none" })}
    >
      {children}
    </Link>
  );
}
