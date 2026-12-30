"use client";
// 本文の読む形（DocView）の画像 1 つ（K-2066）。attachment_id が在る物だけ、住所を読んで画像を出す
import { useEffect, useState } from "react";
import { IMAGE_FAILED, imageSrc } from "./image-node";

export function DocImage({ id, caption }: { id: string; caption: string }) {
  // undefined＝読んでいる・null＝読めない
  const [src, setSrc] = useState<string | null | undefined>(undefined);
  useEffect(() => {
    let on = true;
    setSrc(undefined);
    void imageSrc(id).then((s) => {
      if (on) setSrc(s);
    });
    return () => {
      on = false;
    };
  }, [id]);
  return (
    <div className="k-f4d-img-real" role="img" aria-label={caption}>
      {src ? <img className="k-f4d-img-pic" src={src} alt="" onError={() => setSrc(null)} /> : null}
      {src === null ? IMAGE_FAILED : null}
    </div>
  );
}
