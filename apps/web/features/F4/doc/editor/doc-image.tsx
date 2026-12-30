"use client";
// 本文の読む形（DocView）の画像 1 つ（K-2066）。attachment_id が在る物だけ、中身を受け取って画像を出す
import { useState } from "react";
import { useFileBlob } from "@/lib/use-file-blob";
import { IMAGE_FAILED, imageBlob, imageReading } from "./image-node";

export function DocImage({ id, caption }: { id: string; caption: string }) {
  const f = useFileBlob(id, (o) => imageBlob(id, o));
  // 受け取れたが、画像として描けなかった物
  const [broken, setBroken] = useState<string | null>(null);
  const failed = f.state === "failed" || (f.state === "ready" && broken === f.url);
  return (
    <div className="k-f4d-img-real" role="img" aria-label={caption}>
      {f.state === "ready" && !failed ? (
        <img className="k-f4d-img-pic" src={f.url} alt="" onError={() => setBroken(f.url)} />
      ) : null}
      {f.state === "reading" && f.rate !== null ? imageReading(f.rate) : null}
      {failed ? IMAGE_FAILED : null}
    </div>
  );
}
