"use client";
// 「ファイルを付ける」（K-2066）の下見。作る面の枠・やり取りの書く欄・付いた後・ゲスト・直せない人の形を、本番と同じ部品で並べる。口は呼ばない。
//   見本のファイルは、人が置いたのと同じ受け口（useTalkFiles の add）に渡す
import { useEffect, useMemo, useRef, type ReactNode } from "react";
import {
  FileArea,
  SentFilesBox,
  useTalkFiles,
  type TalkAttach,
  type TalkFileRef,
  type TalkFiles,
} from "@/components/k/talk";
import "@/features/F4/create-ticket/create-ticket.css";
import { PortalFrame, YAMADA } from "@/features/F11/portal/frame";
import { WorkDetail } from "@/features/F11/portal/work";
import { Composer, Post, type PostView } from "@/features/F6/thread/views";

const MB = 1024 * 1024;
const sample = (name: string, bytes = 1200): File => new File([new Uint8Array(bytes)], name);
const never = (): Promise<never> => new Promise<never>(() => undefined);
const noop = (): void => undefined;

/** 途中の割合のまま止まる口・いつも失敗する口・すぐ終わる口 */
const STUCK: TalkAttach = {
  upload: (_f, { onProgress }) => {
    onProgress(0.4);
    return never();
  },
};
const FAILING: TalkAttach = {
  upload: () => Promise.resolve({ ok: false, reason: "通信が切れて、上げられませんでした", retry: true }),
};
/** 見本の決まり：1 つ 2 MB・2 個まで・exe は断る・会社の残りは 1 MB */
const TIGHT: TalkAttach = {
  rule: { accept: [], blocked: ["exe"], maxBytes: 2 * MB, maxCount: 2, room: MB },
  upload: (f) => Promise.resolve({ ok: true, id: f.name }),
};
const OK: TalkAttach = { upload: (f) => Promise.resolve({ ok: true, id: f.name }) };

const ON: readonly TalkFileRef[] = [
  { id: "f1", name: "11月分の請求書.pdf" },
  { id: "f2", name: "入金の画面.png", image: true },
];
const POST: PostView = {
  id: "m1",
  who: { name: "高本 聖斗", initial: "高" },
  time: "14:02",
  body: "請求書を送りました。控えを付けます",
  files: ON,
  menu: "own",
};

function useSamples(attach: TalkAttach, names: readonly File[]): TalkFiles {
  const up = useTalkFiles(attach);
  const done = useRef(false);
  const { add } = up;
  useEffect(() => {
    if (done.current) return;
    done.current = true;
    add(names);
  }, [add, names]);
  return up;
}

function Frame({ title, children }: { title: string; children: ReactNode }) {
  return (
    <main className="k-root k-page" aria-labelledby="mock-v107-files">
      <header className="k-page-head">
        <h1 id="mock-v107-files">{title}</h1>
      </header>
      {children}
    </main>
  );
}

/** 作る面の枠と、やり取りの書く欄に、同じ見本を置く */
function Places({ title, attach, make }: { title: string; attach: TalkAttach; make: () => File[] }) {
  const files = useMemo(make, [make]);
  const create = useSamples(attach, files);
  const talk = useSamples(attach, files);
  return (
    <Frame title={title}>
      <section aria-label="チケットを作る画面">
        <h2>チケットを作る画面・本文</h2>
        <FileArea up={create} className="k-create-drop" />
      </section>
      <section aria-label="やり取り">
        <h2>やり取り</h2>
        <Composer files={talk} />
      </section>
    </Frame>
  );
}

const none = (): File[] => [];
const one = (): File[] => [sample("議事録.docx")];
const two = (): File[] => [sample("見積書.pdf"), sample("条件.txt")];
const over = (): File[] => [
  sample("動画.mp4", 3 * MB),
  sample("設定.exe"),
  sample("図面.pdf", 1.5 * MB),
  sample("条件.txt"),
  sample("控え.txt"),
];

const Empty = () => <Places title="ファイルを付ける：まだ付けていない" attach={OK} make={none} />;
const Up = () => <Places title="ファイルを付ける：上げている途中" attach={STUCK} make={one} />;
const Failed = () => <Places title="ファイルを付ける：上げられなかった" attach={FAILING} make={two} />;
const Over = () => <Places title="ファイルを付ける：上限を超えた" attach={TIGHT} make={over} />;

/** 付いた後：本文の下・やり取りの書き込み。直せる人は本文の物を外せる */
function Attached({ canEdit = true }: { canEdit?: boolean }) {
  return (
    <Frame title={canEdit ? "ファイルを付ける：付いた後" : "ファイルを付ける：閲覧だけの人"}>
      <section aria-label="本文">
        <h2>本文</h2>
        <SentFilesBox files={ON} onOpen={noop} {...(canEdit ? { onRemove: noop } : {})} />
      </section>
      <section aria-label="やり取り">
        <h2>やり取り</h2>
        <Post post={canEdit ? POST : { ...POST, menu: "none" }} onOpenFile={noop} />
      </section>
    </Frame>
  );
}

function Guest() {
  return (
    <PortalFrame user={YAMADA}>
      <WorkDetail
        messages={[
          {
            id: "g1",
            side: "we",
            name: "高本さん（ENGINE BASE）",
            at: "10/30 17:50",
            text: "請求書の控えです。",
            files: ON,
          },
          { id: "g2", side: "they", name: "山田 花子 様", at: "10/31 09:12", text: "受け取りました。" },
        ]}
        onOpenFile={noop}
      />
    </PortalFrame>
  );
}

export const FILE_VIEWS: Readonly<Record<string, () => ReactNode>> = {
  "v107-files-empty": Empty,
  "v107-files-up": Up,
  "v107-files-failed": Failed,
  "v107-files-over": Over,
  "v107-files-on": () => <Attached />,
  "v107-files-guest": Guest,
  "v107-files-read": () => <Attached canEdit={false} />,
};
