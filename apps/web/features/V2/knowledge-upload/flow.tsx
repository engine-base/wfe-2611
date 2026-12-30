"use client";
// ナレッジ（作成でアップロード）の下絵の入れ物（K-2005）：足したページ・フォルダ、開いているページ、小窓、木の開き閉じを持つ。views は描くだけ。
//   木の「＋」→ 本体の小窓「ページかフォルダを足す」→ 中の「ファイルをアップロードする」→ アップロードの小窓（ファイルを選ぶ・× で外す）
//   →「アップロードする」で小窓が閉じ、ファイルごとにページの下書きが木に増えて 1 枚目が開く（本体の書いている形）
//   → しばらくして 自分のAI が読み終わり、題名・1 行の説明・本文に案が入る（読めない・形式が合わない時は、知らせと下書きの上の 1 行）
//   →「書き終える」で木の下書きの印が取れ、読む形になる（本体の流れ：下書き → 公開）。「やめる」は本体の確かめの小窓でページごと消す。
//   小窓の「書き始める」「足す」（ファイル無し）も本体と同じに動く。状態の入口（?state=…）は、最初の値 init を変えた物
import { useEffect, useState, type ReactNode } from "react";
import type { Doc } from "@kaname/contracts";
import { Empty, SubPage, notify } from "@/components/k";
import { KnowledgeLayout } from "@/features/F9/knowledge/knowledge-layout";
import { PageEdit, PageView } from "@/features/F9/knowledge/page-views";
import { treeFor } from "@/features/F9/knowledge/samples";
import { AddDialog } from "@/features/F9/knowledge/tree-ops";
import type { ShelfKind } from "@/features/F9/knowledge/types";
import { DiscardPageDialog } from "@/features/F9/knowledge/write-dialogs";
import { mockHref } from "@/features/V2/soon";
import type { V2FrameIo } from "@/features/V2/types";
import { KU_AI, KU_BASE, KU_BLANK_DOC, KU_DONE_FOOT, KU_FIRST, KU_ROOT, type KuInit } from "./sample";
import { folderOptions, folderPath, shelfTree, toggledTree, type KuFolder } from "./tree";
import { DraftTop, UploadDialog, UploadEntry, draftTitle, type KuPage, type KuPick, type KuShelf } from "./views";

/** 自分のAI が読み終わるまでの間（下絵の見せ方） */
const READ_MS = 1800;
const BASE = treeFor("taka");
const SHELF_NAME: Record<KuShelf, string> = { company: "会社", me: "自分" };
/** 小窓「ページかフォルダを足す」の欄 */
interface AddState {
  shelf: KuShelf;
  kind: "page" | "folder";
  name: string;
  folder: string;
  error?: string | undefined;
}
/** アップロードの小窓：入れる先と、選んだファイル */
interface UploadState {
  shelf: KuShelf;
  folder: string;
  picked: readonly KuPick[];
}
const addAt = (shelf: KuShelf): AddState => ({ shelf, kind: "page", name: "", folder: KU_ROOT });
/** この下絵で足せる棚（会社・自分）。グループの棚は、見ている人が書けないので「＋」が出ない */
const shelfOf = (s: ShelfKind): KuShelf => (s === "company" ? "company" : "me");

export function KnowledgeUploadFlow({
  init,
  io,
}: {
  init: KuInit;
  /** 下見の枠への口（開いているページの題をパンくずの終わりに足す）。渡さなければパンくずは「ナレッジ」のまま */
  io?: V2FrameIo | undefined;
}) {
  const [pages, setPages] = useState<readonly KuPage[]>(init.pages);
  const [folders, setFolders] = useState<readonly KuFolder[]>([]);
  const [open, setOpen] = useState<string | undefined>(init.open ?? KU_FIRST);
  const [picks, setPicks] = useState<readonly KuPick[]>(init.picks.slice(init.upload ?? 0));
  const [add, setAdd] = useState<AddState | undefined>(init.add ? addAt("me") : undefined);
  const [upload, setUpload] = useState<UploadState | undefined>(
    init.upload === undefined ? undefined : { shelf: "me", folder: KU_ROOT, picked: init.picks.slice(0, init.upload) },
  );
  /** 押してアップロードした物（読み終わったら結果を下書きに入れる） */
  const [reading, setReading] = useState<readonly KuPick[]>([]);
  const [toggled, setToggled] = useState<ReadonlySet<string>>(new Set());
  const [drawer, setDrawer] = useState(false);
  const [discard, setDiscard] = useState(false);
  const [titleError, setTitleError] = useState<string | null>(null);
  const [count, setCount] = useState(0);

  useEffect(() => {
    if (reading.length === 0) return;
    const t = setTimeout(() => {
      setPages((cur) =>
        cur.map((p) => {
          const r = reading.find((x) => x.id === p.id)?.result;
          return r
            ? { ...p, status: r.status, title: r.title ?? p.title, desc: r.desc ?? p.desc, doc: r.doc ?? p.doc }
            : p;
        }),
      );
      for (const r of reading) {
        if (r.result.status === "ready")
          notify(`${KU_AI}が読み終わりました`, { description: `「${r.file}」の下書きに案を入れました` });
        else if (r.result.status === "failed")
          notify(`「${r.file}」は読めませんでした`, { type: "error", description: "下書きは残っています" });
        else notify(`「${r.file}」は形式が合いません`, { description: "顧客リストは台帳の「リストを取り込む」から" });
      }
      setReading([]);
    }, READ_MS);
    return () => clearTimeout(t);
  }, [reading]);

  const input = (shelf: KuShelf) => ({ shelf, pages, folders, toggled });
  const trees: Record<KuShelf, ReturnType<typeof shelfTree>> = {
    company: shelfTree(BASE.companyNodes, input("company")),
    me: shelfTree(BASE.myNodes, input("me")),
  };
  const page = pages.find((p) => p.id === open);
  const base = open ? KU_BASE[open] : undefined;
  // パンくず：ページを開いている間は「ナレッジ › 見出し」（終わりは、その頁の見出し h1 と同じ字。下書きは「何の下書きか」・読む形は題名）。
  //   親の「ナレッジ」を押すと、ページを閉じる。本体のパンくずは間に棚とフォルダも並ぶ（features/F9/knowledge/shape.ts の crumbsOf）
  const heading = page ? (page.draft ? draftTitle(page) : page.title) : (base?.title ?? null);
  useEffect(() => {
    if (!io) return undefined;
    io.onCrumb(heading, () => setOpen(undefined));
    return () => io.onCrumb(null);
  }, [io, heading]);
  const patch = (id: string, v: Partial<KuPage>): void =>
    setPages((cur) => cur.map((p) => (p.id === id ? { ...p, ...v } : p)));
  const placeOf = (p: KuPage) => ({
    shelf: p.shelf,
    shelfName: SHELF_NAME[p.shelf],
    folders: folderPath(trees[p.shelf], p.folder),
  });
  const openPage = (id: string): void => {
    setOpen(id);
    setTitleError(null);
    setDrawer(false);
  };

  const submitAdd = (): void => {
    if (!add) return;
    const name = add.name.trim();
    if (!name) {
      setAdd({ ...add, error: add.kind === "page" ? "題名を入れてください" : "フォルダの名前を入れてください" });
      return;
    }
    const id = `new-${count + 1}`;
    setCount(count + 1);
    if (add.kind === "folder") {
      setFolders([...folders, { id, name, shelf: add.shelf, parent: add.folder }]);
      notify("フォルダを足しました");
    } else {
      const blank: KuPage = {
        id,
        shelf: add.shelf,
        folder: add.folder,
        draft: true,
        status: "blank",
        title: name,
        desc: "",
        doc: KU_BLANK_DOC,
      };
      setPages([blank, ...pages]);
      openPage(id);
    }
    setAdd(undefined);
  };
  const closeUpload = (): void => {
    // 選んだまま閉じた物は、選べる見本に戻す
    setPicks([...(upload?.picked ?? []), ...picks]);
    setUpload(undefined);
  };
  const submitUpload = (): void => {
    const first = upload?.picked[0];
    if (!upload || !first) return;
    const stopped = Boolean(init.stopped);
    const made = upload.picked.map((f): KuPage => ({
      id: f.id,
      file: f.file,
      shelf: upload.shelf,
      folder: upload.folder,
      draft: true,
      status: stopped ? "queued" : "reading",
      title: f.file.replace(/\.[^.]+$/, ""),
      desc: "",
      doc: KU_BLANK_DOC,
    }));
    setPages([...made, ...pages]);
    if (!stopped) setReading(upload.picked);
    setUpload(undefined);
    openPage(first.id);
    notify("アップロードしました", {
      description: stopped
        ? "ページの下書きができました。AI が動き出してから読みます"
        : `ページの下書きができました。${KU_AI}が読んでいます`,
    });
  };
  const finish = (p: KuPage): void => {
    if (!p.title.trim()) {
      setTitleError("題名を入れてください");
      return;
    }
    patch(p.id, { draft: false });
    notify("ページを書き終えました");
  };
  const drop = (p: KuPage): void => {
    setPages(pages.filter((x) => x.id !== p.id));
    setReading(reading.filter((x) => x.id !== p.id));
    setDiscard(false);
    setOpen(undefined);
    notify("ページを消しました");
  };

  const body = (): ReactNode => {
    if (page?.draft) {
      const still = page.status === "reading";
      return (
        <PageEdit
          key={`${page.id}:${page.status}`}
          place={placeOf(page)}
          title={page.title}
          desc={page.desc}
          saved={still ? "" : "自動で保存しました"}
          doc={page.doc}
          // 読んでいる間は欄を読むだけにする（読み終わった案で上書きされるため）
          onTitle={
            still
              ? undefined
              : (title) => {
                  setTitleError(null);
                  patch(page.id, { title });
                }
          }
          onDesc={still ? undefined : (desc) => patch(page.id, { desc })}
          onDoc={(doc: Doc) => patch(page.id, { doc })}
          onCancel={() => setDiscard(true)}
          onFinish={() => finish(page)}
          titleError={titleError}
          doneDisabled={still}
          notice={
            <DraftTop
              ai={KU_AI}
              page={page}
              recordsHref={mockHref("records", "import")}
              onReupload={() => setUpload({ shelf: page.shelf, folder: page.folder, picked: [] })}
            />
          }
        />
      );
    }
    if (page)
      return (
        <PageView
          place={placeOf(page)}
          title={page.title}
          desc={page.desc}
          acts={page.shelf === "me" ? ["must-off", "raise", "edit"] : ["must-off", "edit"]}
          // 本体と同じ帯の操作（必ず守る・上の棚に上げる・直す・…）は、この下絵では動きを持たない（押せない形で出す）
          handlers={{ acts: {}, more: {} }}
          foot={KU_DONE_FOOT}
          doc={page.doc}
        />
      );
    if (base)
      return (
        <PageView
          place={base.place}
          title={base.title}
          desc={base.desc}
          acts={base.acts}
          must={base.must}
          handlers={{ acts: {}, more: {} }}
          foot={base.foot}
          doc={base.doc}
        />
      );
    return (
      <>
        <h1 className="sr-only">ナレッジ</h1>
        <Empty title="左の木からページを選んでください" />
      </>
    );
  };

  return (
    <>
      <SubPage title="ナレッジ">
        <KnowledgeLayout
          tree={{
            data: {
              ...BASE,
              companyNodes: trees.company,
              groups: BASE.groups.map((g) => ({ ...g, nodes: toggledTree(g.nodes, toggled) })),
              myNodes: trees.me,
            },
            current: page || base ? open : undefined,
            drawerOpen: drawer,
            onCloseDrawer: () => setDrawer(false),
            acts: {
              // 開けるのは、この下絵が中身を持つページ（足した物・本体の見本の 3 枚）だけ
              onOpenPage: (id) => {
                if (pages.some((p) => p.id === id) || KU_BASE[id]) openPage(id);
              },
              onToggleFolder: (id) => {
                const next = new Set(toggled);
                if (next.has(id)) next.delete(id);
                else next.add(id);
                setToggled(next);
              },
              // 木の「＋」＝本体の作成の入口。小窓を開いたら、引き出しの木は閉じる（本体と同じ）
              onAdd: (target) => {
                setDrawer(false);
                setAdd(addAt(shelfOf(target.shelf)));
              },
            },
          }}
          place={page ? [SHELF_NAME[page.shelf], page.title].join(" › ") : base ? base.title : "ナレッジ"}
          onOpenDrawer={() => setDrawer(true)}
        >
          {body()}
        </KnowledgeLayout>
      </SubPage>
      {add ? (
        <AddDialog
          shelf={SHELF_NAME[add.shelf]}
          kind={add.kind}
          name={add.name}
          folders={folderOptions(trees[add.shelf], SHELF_NAME[add.shelf])}
          folder={add.folder}
          error={add.error}
          onKind={(kind) => setAdd({ ...add, kind, error: undefined })}
          onName={(name) => setAdd({ ...add, name, error: undefined })}
          onFolder={(folder) => setAdd({ ...add, folder })}
          onSubmit={submitAdd}
          onClose={() => setAdd(undefined)}
          extra={
            <UploadEntry
              onUpload={() => {
                setUpload({ shelf: add.shelf, folder: add.folder, picked: [] });
                setAdd(undefined);
              }}
            />
          }
        />
      ) : null}
      {upload ? (
        <UploadDialog
          ai={KU_AI}
          shelf={SHELF_NAME[upload.shelf]}
          picked={upload.picked.map((f) => ({ id: f.id, file: f.file }))}
          canPick={picks.length > 0}
          stopped={init.stopped}
          onPick={() => {
            const next = picks[0];
            if (!next) return;
            setUpload({ ...upload, picked: [...upload.picked, next] });
            setPicks(picks.slice(1));
          }}
          onUnpick={(id) => {
            const back = upload.picked.find((f) => f.id === id);
            setUpload({ ...upload, picked: upload.picked.filter((f) => f.id !== id) });
            if (back) setPicks([back, ...picks]);
          }}
          onClose={closeUpload}
          onSubmit={submitUpload}
        />
      ) : null}
      {page?.draft ? (
        <DiscardPageDialog
          open={discard}
          busy={false}
          errorCode={null}
          onKeep={() => setDiscard(false)}
          onDiscard={() => drop(page)}
        />
      ) : null}
    </>
  );
}
