"use client";
// 成果物（D-106）を会話につなぐ：返事から書き出すと横に開く。閉じても会話の中の札から開き直せる
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Download, FileText } from "lucide-react";
import { useCallback, useEffect, useState, type ReactNode } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import type { Agent } from "@/lib/agent";
import { artifactCreate, artifactDownload, artifactList, type AgentMsg, type ArtifactItem } from "@/lib/auth/ext";
import { ArtifactPanel } from "./artifact";
import type { ExportFn } from "./markdown";
import { saveFile } from "./save-file";

/** 返事の 1 行目を落とすファイルの名前にする（見出し・箇条書きの印は外す） */
const titleOf = (md: string): string =>
  (
    md
      .split("\n")
      .map((l) =>
        l
          .replace(/^\s*(#{1,6}\s+|>\s*|[-*+]\s+(\[[ xX]\]\s+)?|\d+[.)]\s+)/, "")
          .replace(/[*_`~]/g, "")
          .trim(),
      )
      .find(Boolean) ?? "自分のAIの返事から"
  ).slice(0, 80);
const saveReply = (text: string): void =>
  saveFile(
    new Blob([text], { type: "text/markdown;charset=utf-8" }),
    `${titleOf(text).replace(/[\\/:*?"<>|]/g, "_")}.md`,
  );
const kindOf = (format: string): string => (format === "csv" ? "表" : format === "md" ? "文書" : format.toUpperCase());

function ArtifactCard({ a, onOpen }: { a: ArtifactItem; onOpen: (id: string) => void }) {
  const download = async () => {
    try {
      const f = await artifactDownload(a.id);
      saveFile(f.blob, f.name);
    } catch (e) {
      toast(e instanceof Error ? e.message : "落とせませんでした");
    }
  };
  return (
    <div className="kc">
      <div className="fcard" data-art-card={a.id}>
        <FileText />
        <div>
          <b>{a.title}</b>
          <span className="muted">
            {kindOf(a.format)} · 版 {a.current_version} · 成果物
          </span>
        </div>
        <Button size="sm" variant="ghost" onClick={() => onOpen(a.id)} data-art-open>
          横で開く
        </Button>
        <Button size="sm" variant="ghost" icon={<Download />} onClick={() => void download()}>
          落とす
        </Button>
      </div>
    </div>
  );
}

export interface TalkArtifacts {
  open: boolean;
  /** 返事 1 つの下に置く物：成果物の札と「書き出す・手元に落とす」 */
  under: (m: AgentMsg, last: boolean) => ReactNode;
  exportFrom: (messageId: string) => ExportFn;
  /** 横に開いた成果物 */
  dock: ReactNode;
}

export function useTalkArtifacts(agent: Agent): TalkArtifacts {
  const qc = useQueryClient();
  const conv = agent.conversationId;
  const list = useQuery({
    queryKey: ["agent-artifacts", conv],
    queryFn: () => artifactList(conv),
    enabled: !!conv,
  });
  // 返事の文は書きながら先に出る（D-112）ので、返事が出た時だけでなく、仕事が終わった時（結末で返事に結ばれる・D-121）にも読み直す
  const replies = (agent.state?.messages ?? []).filter((m) => m.who === "ai").length;
  const job = agent.state?.work?.job_id ?? null;
  useEffect(() => {
    if (conv) void qc.invalidateQueries({ queryKey: ["agent-artifacts", conv] });
  }, [replies, job, conv, qc]);
  const [openId, setOpenId] = useState<string | null>(null);
  useEffect(() => setOpenId(null), [conv]);
  const exportFrom = useCallback(
    (messageId: string): ExportFn =>
      (text, format) =>
        void artifactCreate({ message_id: messageId, text, format })
          .then((a) => {
            void qc.invalidateQueries({ queryKey: ["agent-artifacts"] });
            setOpenId(a.id);
          })
          .catch((e: unknown) => toast(e instanceof Error ? e.message : "書き出せませんでした")),
    [qc],
  );
  const under = (m: AgentMsg, last: boolean): ReactNode => (
    <div className="k-agent-under">
      {(list.data ?? [])
        .filter((a) => a.message_id === m.id)
        .map((a) => (
          <ArtifactCard key={a.id} a={a} onOpen={setOpenId} />
        ))}
      <div className="k-aitalk-acts" data-last={last || undefined}>
        <button type="button" className="k-aitalk-act" onClick={() => exportFrom(m.id)(m.text, "md")} data-export>
          <FileText size={14} aria-hidden="true" />
          書き出す
        </button>
        <button type="button" className="k-aitalk-act" onClick={() => saveReply(m.text)} data-download>
          <Download size={14} aria-hidden="true" />
          手元に落とす
        </button>
      </div>
    </div>
  );
  return {
    open: openId !== null,
    under,
    exportFrom,
    dock: openId ? (
      <div className="kc">
        <div className="artdock">
          <ArtifactPanel id={openId} onClose={() => setOpenId(null)} />
        </div>
      </div>
    ) : null,
  };
}
