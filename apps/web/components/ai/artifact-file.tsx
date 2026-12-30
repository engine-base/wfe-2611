"use client";
// 成果物のファイルを横で見せる・手元に落とす（D-106.5・D-106.7・K-2066）。
//   画像・PDF・動画・音声は、Kaname の口から受け取って blob: の住所で見せる（大きい物も同じ道）。
//   1 つの大きさの上限（会社のプランの値）を超える物は手元に溜めず、見せる代わりに落としてもらう
import { RefreshCw } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { fileSizeLimit } from "@/lib/attachments";
import { artifactDownload, artifactGet, type Artifact } from "@/lib/auth/ext";
import { DownloadError, readFile } from "@/lib/download-net";
import { percent, useFileBlob } from "@/lib/use-file-blob";
import { saveByLink, saveFile } from "./save-file";

const IMAGE = /^(png|jpe?g|gif|webp|svg)$/i;
const VIDEO = /^(mp4|webm|mov)$/i;
const AUDIO = /^(mp3|m4a|wav|ogg)$/i;
const PDF = /^pdf$/i;
const PDF_TYPE = "application/pdf";
const limit = () => fileSizeLimit("clone-chat");

export function ArtifactFile({ a }: { a: Artifact }) {
  const known = [IMAGE, VIDEO, AUDIO, PDF].some((r) => r.test(a.format));
  if (!known) return <p className="muted">この種類はここでは見られません。落として開いてください</p>;
  if (!a.url) return <p className="muted">中身を開けませんでした。落としてから開いてください</p>;
  return <Shown a={a} url={a.url} />;
}

function Shown({ a, url }: { a: Artifact; url: string }) {
  const f = useFileBlob(`${a.id}:${a.viewing}`, async (o) => {
    const renew = async () => (await artifactGet(a.id, a.viewing)).url ?? null;
    const { blob } = await readFile({ url, renew }, { ...o, limit });
    // 枠（iframe）に入れるのは、口が中身の頭まで確かめて PDF だと答えた物だけ。HTML が枠の中で画面として開くことは無い
    return PDF.test(a.format) && blob.type !== PDF_TYPE ? null : blob;
  });
  if (f.state === "reading")
    return (
      <p className="muted" role="status">
        {f.rate === null ? "読んでいます" : `読んでいます… ${percent(f.rate)}`}
      </p>
    );
  if (f.state === "failed")
    return f.big ? (
      <p className="muted">大きいので、ここでは見られません。落として開いてください</p>
    ) : (
      <>
        <p className="muted" role="alert">
          中身を開けませんでした。もう一度読むか、落としてから開いてください
        </p>
        <Button size="sm" variant="outline" icon={<RefreshCw />} onClick={f.again}>
          もう一度読む
        </Button>
      </>
    );
  if (IMAGE.test(a.format)) return <img className="amedia" src={f.url} alt={a.title} />;
  if (VIDEO.test(a.format)) return <video className="amedia" src={f.url} controls />;
  if (AUDIO.test(a.format)) return <audio src={f.url} controls style={{ width: "100%" }} />;
  return <iframe className="apdf" src={f.url} title={a.title} />;
}

export interface ArtifactSave {
  save: () => void;
  busy: boolean;
  /** 押す所の字。受け取っている間は進み */
  label: (idle: string) => string;
}
/** 落とす。version が null なら今の版 */
export function useArtifactSave(id: string, version: number | null): ArtifactSave {
  const [busy, setBusy] = useState(false);
  const [rate, setRate] = useState<number | null>(null);
  const run = async (): Promise<void> => {
    setBusy(true);
    try {
      const f = await artifactDownload(id, version, { onProgress: setRate, limit });
      saveFile(f.blob, f.name);
    } catch (e) {
      const big = e instanceof DownloadError && e.kind === "big";
      // 手元に溜めない大きさの物は、ブラウザに直に落とさせる（頁を移す形なので、置き場への 302 のまま動く）
      const url = big
        ? await artifactGet(id, version).then(
            (a) => a.url ?? null,
            () => null,
          )
        : null;
      if (url) saveByLink(`${url}&dl=1`);
      else toast((!big && e instanceof Error && e.message) || "落とせませんでした。もう一度押してください");
    } finally {
      setBusy(false);
      setRate(null);
    }
  };
  return {
    save: () => void run(),
    busy,
    label: (idle) => (busy && rate !== null ? `落としています… ${percent(rate)}` : idle),
  };
}
