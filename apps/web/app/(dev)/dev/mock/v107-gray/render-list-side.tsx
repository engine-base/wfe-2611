"use client";
// 一覧の右の列のリンクの下絵の描き手（K-1968・Kaname の中のチケット DEV-89）：本番の部品 FirstSide・MainSide に見本の値を渡すだけ（口は呼ばない。口を読む区画「動き」は選んだ人だけの物なので、はじめの形のとおり出さない）
import type { ReactNode } from "react";
import { FirstSide, MainSide } from "@/features/F4/ticket-list/list-side";
import type { SetupTasks } from "@/features/F4/ticket-list/use-ticket-list";
import "@/features/F4/ticket-list/ticket-list.css";

const noop = (): void => undefined;
const SETUP: SetupTasks = { show: false, tasks: [], done: 0, total: 0, pending: null, skip: noop, close: noop };

export function ListSideLinks(): ReactNode {
  return (
    <main className="k-root k-page" aria-labelledby="mock-v107-list-side-state">
      <header className="k-page-head">
        <h1 id="mock-v107-list-side-state">一覧の右の列：今ある画面へのリンク</h1>
      </header>
      <FirstSide setup={SETUP} />
      <MainSide name="高本" approvals={{ state: "ok", rows: [] }} hidden={["moves"]} />
    </main>
  );
}
