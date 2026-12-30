// 本文の画像（K-2066）の節の描き。直す形（editor）と、読むだけの編集の部品（doc-view-live）が同じ物を使う。
//   attachment_id が在れば、見る権限を口が確かめてから中身を受け取って出す（大きい画像も同じ・lib/download-net）。無い画像（前からの置き場）は今までどおり名前だけ。
//   上げた直後の画像は、手元の中身をそのまま出す（受け取り直さない）
import { readAttachment } from "@/lib/attachments";
import type { ReadOptions } from "@/lib/download-net";
import { percent } from "@/lib/use-file-blob";

export const IMAGE_FAILED = "画像を読み込めませんでした";
/** 本文に置ける画像の種類（ブラウザがそのまま描ける物） */
export const IMAGE_TYPES = [".png", ".jpg", ".jpeg", ".gif", ".webp"] as const;
export const isImageFile = (f: { name: string }): boolean =>
  IMAGE_TYPES.some((ext) => f.name.toLowerCase().endsWith(ext));

export const imageReading = (rate: number): string => `画像を読んでいます… ${percent(rate)}`;

/** この頁で上げた画像の、手元のファイル（頁を離れるまで） */
const fresh = new Map<string, File>();
export function rememberImage(id: string, file: File): void {
  if (!fresh.has(id)) fresh.set(id, file);
}
export async function imageBlob(id: string, o: ReadOptions = {}): Promise<Blob | null> {
  return fresh.get(id) ?? (await readAttachment(id, "tickets", o));
}

interface ImageAttrs {
  caption: string;
  id: string | null;
}
export const imageAttrs = (attrs: Record<string, unknown>): ImageAttrs => ({
  caption: String(attrs["caption"] ?? ""),
  id: typeof attrs["attachment_id"] === "string" ? attrs["attachment_id"] : null,
});

const el = (tag: string, attrs: Record<string, string>, text?: string): HTMLElement => {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v);
  if (text !== undefined) e.textContent = text;
  return e;
};
/** 画像を読んで box に置く。読めなければ box に訳を出す */
async function fill(box: HTMLElement, id: string): Promise<void> {
  const ctl = new AbortController();
  let shown = false;
  const onProgress = (rate: number): void => {
    // 編集の部品は、消した節を知らせてくれない。一度出た箱が頁から消えていたら、残りは受け取らない
    if (shown && !box.isConnected) return ctl.abort();
    shown = box.isConnected;
    box.textContent = imageReading(rate);
  };
  const blob = await imageBlob(id, { signal: ctl.signal, onProgress }).catch(() => null);
  if (blob === null) {
    box.textContent = IMAGE_FAILED;
    return;
  }
  const src = URL.createObjectURL(blob);
  const img = document.createElement("img");
  img.className = "k-f4d-img-pic";
  // 名前は箱（role="img"）が持つ
  img.alt = "";
  // 描き終えたら住所は要らない（出ている画像は残る）
  img.onload = () => URL.revokeObjectURL(src);
  img.onerror = () => {
    URL.revokeObjectURL(src);
    box.textContent = IMAGE_FAILED;
  };
  img.src = src;
  box.replaceChildren(img);
}

/** 直す形：図の箱（figure・role="img"）の中に画像と名前 */
export function editFigure({ caption, id }: ImageAttrs): HTMLElement {
  const figure = el("figure", {
    "data-k-image": "",
    "data-caption": caption,
    ...(id ? { "data-attachment-id": id } : {}),
    class: "k-f4d-figure",
    role: "img",
    "aria-label": caption,
  });
  if (id) {
    const box = el("div", { class: "k-f4d-img-real" });
    figure.append(box);
    void fill(box, id);
  }
  figure.append(el("figcaption", {}, caption));
  return figure;
}
/** 読む形：DocView（doc-view.tsx）の画像と同じ形 */
export function readFigure({ caption, id }: ImageAttrs): HTMLElement {
  const figure = el("figure", { class: "k-f4d-img" });
  const box = el(
    "div",
    { class: id ? "k-f4d-img-real" : "k-f4d-img-box", role: "img", "aria-label": caption },
    id ? undefined : "画像",
  );
  figure.append(box, el("figcaption", {}, caption));
  if (id) void fill(box, id);
  return figure;
}

interface DocNode {
  type?: string;
  attrs?: Record<string, unknown> | null;
  content?: DocNode[];
}
/** 文書の中の画像の attachment_id（出てくる順・重ねない） */
export function imageIds(doc: unknown): string[] {
  const out = new Set<string>();
  const walk = (n: DocNode): void => {
    const id = n.type === "image" ? n.attrs?.["attachment_id"] : null;
    if (typeof id === "string") out.add(id);
    n.content?.forEach(walk);
  };
  if (doc && typeof doc === "object") walk(doc as DocNode);
  return [...out];
}
