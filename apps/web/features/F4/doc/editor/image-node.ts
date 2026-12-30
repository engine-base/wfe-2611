// 本文の画像（K-2066）の節の描き。直す形（editor）と、読むだけの編集の部品（doc-view-live）が同じ物を使う。
//   attachment_id が在れば、見る権限を口が確かめた期限つきの住所を読んで出す。無い画像（前からの置き場）は今までどおり名前だけ。
//   上げた直後の画像は、手元の中身をそのまま出す（住所を読み直さない）
import { readAttachmentUrl } from "@/lib/attachments";

export const IMAGE_FAILED = "画像を読み込めませんでした";
/** 本文に置ける画像の種類（ブラウザがそのまま描ける物） */
export const IMAGE_TYPES = [".png", ".jpg", ".jpeg", ".gif", ".webp"] as const;
export const isImageFile = (f: { name: string }): boolean =>
  IMAGE_TYPES.some((ext) => f.name.toLowerCase().endsWith(ext));

/** この頁で上げた画像の、手元の住所（頁を離れるまで） */
const fresh = new Map<string, string>();
export function rememberImage(id: string, file: File): void {
  if (!fresh.has(id)) fresh.set(id, URL.createObjectURL(file));
}
export async function imageSrc(id: string): Promise<string | null> {
  const here = fresh.get(id);
  if (here) return here;
  const at = await readAttachmentUrl(id, "tickets");
  return at.ok ? at.url : null;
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
  const src = await imageSrc(id);
  if (src === null) {
    box.textContent = IMAGE_FAILED;
    return;
  }
  const img = document.createElement("img");
  img.className = "k-f4d-img-pic";
  // 名前は箱（role="img"）が持つ
  img.alt = "";
  img.onerror = () => {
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
