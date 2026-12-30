"use client";
// 下絵（K-2070・M-08）：成果物の「データを見る」。チケットの成果物のカードから小窓を開き、版を選び直して項目と値を読む。口は呼ばない
import { useState, type ReactNode } from "react";
import { Dialog, Prose } from "@/components/k";
import { ArtifactDataDialog, type ArtifactDataState } from "@/features/F5/decide-more/artifact-data";
import { ArtifactCardMore } from "@/features/F5/more/artifact";
import type { Theme } from "@/lib/theme";
import { DATA_VERSIONS, EG128, TEXT_ONLY, invoiceText } from "./decide-sample";
import { TicketFrame, useAfter } from "./render-decide-frame";

const READY: ArtifactDataState = { kind: "ready", versions: DATA_VERSIONS };
const MEMO = "打ち合わせのまとめ\n次回までに、見積の範囲と納期を決める。";

function DataScene({
  theme,
  first,
  start = "data",
  text = invoiceText,
  viewer = "高本",
}: {
  theme: Theme;
  first: ArtifactDataState;
  /** 初めに開いておく小窓（null＝カードの「データを見る」を押すところから） */
  start?: "data" | null;
  text?: string;
  viewer?: string;
}) {
  const [state, setState] = useState(first);
  const [open, setOpen] = useState<"data" | "text" | null>(start);
  const { after } = useAfter();
  const close = (o: boolean) => {
    if (!o) setOpen(null);
  };
  const version = first === READY ? DATA_VERSIONS.length : 1;
  return (
    <TicketFrame
      theme={theme}
      viewer={viewer}
      ticket={EG128}
      stage="承認待ち"
      below={
        <ArtifactCardMore
          version={version}
          text={text}
          dryRun={false}
          onOpen={() => setOpen("text")}
          onData={() => setOpen("data")}
        />
      }
    >
      <ArtifactDataDialog
        target={`${EG128.number} ${EG128.title}`}
        state={state}
        open={open === "data"}
        onOpenChange={close}
        onRetry={() => {
          setState({ kind: "loading" });
          after(() => setState(READY));
        }}
      />
      <Dialog title="成果物" open={open === "text"} onOpenChange={close}>
        <Prose>{text}</Prose>
      </Dialog>
    </TicketFrame>
  );
}

type View = (p: { theme: Theme }) => ReactNode;
export const ARTIFACT_DATA_VIEWS: Readonly<Record<string, View>> = {
  "v107-data": ({ theme }) => <DataScene theme={theme} first={READY} start={null} />,
  "v107-data-empty": ({ theme }) => (
    <DataScene theme={theme} first={{ kind: "ready", versions: TEXT_ONLY }} text={MEMO} />
  ),
  "v107-data-failed": ({ theme }) => <DataScene theme={theme} first={{ kind: "failed" }} />,
  "v107-data-wait": ({ theme }) => <DataScene theme={theme} first={{ kind: "loading" }} />,
  "v107-data-denied": ({ theme }) => <DataScene theme={theme} first={{ kind: "denied" }} viewer="鈴木" />,
};
