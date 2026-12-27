"use client";
// ナレッジ（取り込む）の下絵の入れ物（K-2005）：読んだ結果の行・取り込み済み・開いているページ・小窓で選んだファイル・木の開き閉じを持つ。views は描くだけ。
//   取り込む → 小窓（ファイルを選ぶ・× で外す）→「読ませる」で小窓が閉じ、行が「読んでいます」で足される → しばらくして読んだ結果
//   （確認待ち＝「自分」の棚に下書きのページが増える／読めませんでした／形式が合いません）→「確かめる」で案のページが開く
//   →「ナレッジに入れる」で下書きの印が取れ、取り込み済みに並び、知らせが出る（「捨てる」は案を消して一覧へ戻る）。
//   AI が止まっている時は、入れた物は「読むのを待っています」のまま。木は本体の部品：下書き・取り込んだページを押すと開く。
//   状態の入口（?state=…）は、最初の値 init を変えた物
import { useEffect, useState } from "react";
import { notify } from "@/components/k";
import { KnowledgeLayout } from "@/features/F9/knowledge/knowledge-layout";
import { treeFor } from "@/features/F9/knowledge/samples";
import type { TreeNode } from "@/features/F9/knowledge/types";
import { mockHref } from "@/features/V2/soon";
import { KI_AI, KI_PAGES, type KiInit } from "./sample";
import { ImportBar, ImportDialog, ImportList, ImportPage, type KiDone, type KiRow } from "./views";

/** 自分のAI が読み終わるまでの間（下絵の見せ方） */
const READ_MS = 1800;
const BASE = treeFor("taka");

/** 押したフォルダの開き閉じを木に写す */
const toggled = (nodes: readonly TreeNode[], ids: ReadonlySet<string>): TreeNode[] =>
  nodes.map((n) =>
    n.kind === "folder"
      ? { ...n, open: ids.has(n.id) ? !n.open : Boolean(n.open), children: toggled(n.children, ids) }
      : n,
  );

export function KnowledgeImportFlow({ init }: { init: KiInit }) {
  const [rows, setRows] = useState<readonly KiRow[]>(init.rows);
  const [done, setDone] = useState<readonly KiDone[]>(init.done);
  const [open, setOpen] = useState<string | undefined>(init.open);
  /** まだ選べる見本のファイル・小窓で選んだファイル（小窓が閉じている時は undefined） */
  const [picks, setPicks] = useState<readonly KiRow[]>(init.picks.slice(init.dialog ?? 0));
  const [picked, setPicked] = useState<readonly KiRow[] | undefined>(
    init.dialog === undefined ? undefined : init.picks.slice(0, init.dialog),
  );
  /** 押して読ませた物（読み終わったら結果の行に替える） */
  const [reading, setReading] = useState<readonly KiRow[]>([]);
  const [folders, setFolders] = useState<ReadonlySet<string>>(new Set());
  const [drawer, setDrawer] = useState(false);

  useEffect(() => {
    if (reading.length === 0) return;
    const t = setTimeout(() => {
      setRows((cur) => cur.map((r) => reading.find((x) => x.id === r.id) ?? r));
      setReading([]);
      notify(`${KI_AI}が読み終わりました`, { description: "読んだ結果を確かめてください" });
    }, READ_MS);
    return () => clearTimeout(t);
  }, [reading]);

  const waiting = rows.filter((r) => r.status === "waiting");
  const page = open ? KI_PAGES[open] : undefined;
  const isDraft = waiting.some((r) => r.id === open);
  const closeDialog = (): void => {
    // 選んだまま閉じた物は、選べる見本に戻す
    setPicks([...(picked ?? []), ...picks]);
    setPicked(undefined);
  };
  const read = (): void => {
    if (!picked || picked.length === 0) return;
    const stopped = init.stopped !== undefined;
    setRows([
      ...picked.map((r): KiRow => ({
        id: r.id,
        file: r.file,
        status: stopped ? "queued" : "reading",
        excerpt: stopped ? "AI が動き出したら読んで案を出します" : `${KI_AI}が読んでいます`,
      })),
      ...rows,
    ]);
    if (!stopped) setReading(picked);
    setPicked(undefined);
    setOpen(undefined);
  };
  const put = (): void => {
    if (!page) return;
    setRows(rows.filter((r) => r.id !== page.id));
    setDone([{ id: page.id, when: "今日", what: page.file, title: page.title, place: "自分" }, ...done]);
    notify("ナレッジに入れました", { description: `「${page.title}」は「自分」の棚に入りました` });
  };
  const discard = (): void => {
    if (!page) return;
    setRows(rows.filter((r) => r.id !== page.id));
    setOpen(undefined);
    notify("案を捨てました");
  };

  const mine: TreeNode[] = [
    ...waiting.map((r): TreeNode => ({ kind: "page", id: r.id, title: r.title ?? r.file, mark: "draft" })),
    ...done.map((d): TreeNode => ({ kind: "page", id: d.id, title: d.title })),
    ...BASE.myNodes,
  ];
  const openable = (id: string): boolean => waiting.some((r) => r.id === id) || done.some((d) => d.id === id);

  return (
    <>
      <KnowledgeLayout
        tree={{
          data: {
            ...BASE,
            companyNodes: toggled(BASE.companyNodes, folders),
            groups: BASE.groups.map((g) => ({ ...g, nodes: toggled(g.nodes, folders) })),
            myNodes: mine,
          },
          current: page ? open : undefined,
          drawerOpen: drawer,
          onCloseDrawer: () => setDrawer(false),
          acts: {
            // 開けるのは、この下絵が中身を持つページ（案の下書き・取り込んだページ）だけ
            onOpenPage: (id) => {
              if (!openable(id)) return;
              setOpen(id);
              setDrawer(false);
            },
            onToggleFolder: (id) => {
              const next = new Set(folders);
              if (next.has(id)) next.delete(id);
              else next.add(id);
              setFolders(next);
            },
            inertAdd: true,
          },
        }}
        place={page ? `自分 › ${page.title}` : "ナレッジ"}
        onOpenDrawer={() => setDrawer(true)}
      >
        <ImportBar
          waiting={waiting.length}
          onList={page ? () => setOpen(undefined) : undefined}
          onImport={() => setPicked([])}
        />
        {page ? (
          <ImportPage ai={KI_AI} page={page} draft={isDraft} onPut={put} onDiscard={discard} />
        ) : (
          <ImportList
            ai={KI_AI}
            rows={rows}
            done={done}
            stopped={init.stopped}
            recordsHref={mockHref("records", "import")}
            onImport={() => setPicked([])}
            onOpen={setOpen}
            onDrop={(id) => setRows(rows.filter((r) => r.id !== id))}
          />
        )}
      </KnowledgeLayout>
      {picked ? (
        <ImportDialog
          ai={KI_AI}
          picked={picked.map((r) => ({ id: r.id, file: r.file }))}
          canPick={picks.length > 0}
          stopped={init.stopped !== undefined}
          onPick={() => {
            const next = picks[0];
            if (!next) return;
            setPicked([...picked, next]);
            setPicks(picks.slice(1));
          }}
          onUnpick={(id) => {
            const back = picked.find((r) => r.id === id);
            setPicked(picked.filter((r) => r.id !== id));
            if (back) setPicks([back, ...picks]);
          }}
          onClose={closeDialog}
          onRead={read}
        />
      ) : null}
    </>
  );
}
