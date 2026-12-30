// 置き場の物をブラウザへ返す時の決まり（関門 C4 の中だけ・K-2066）。受け口（/files/:ref）・成果物の保存・置き場の期限つき URL が、全部ここを通る。
//   上げた人が作った中身を、Kaname の住所の画面として動かさない：
//     その場で開くのは、絵（png・jpeg・gif・webp）と PDF だけ。中身の頭も、その種類の印と合う時だけ
//     ほか（html・svg・xml・js・分からない物）は、いつも保存。種類は上げた人の言い分を使わず application/octet-stream
//     （成果物の svg・音・動画だけは、画面の img・video・audio が読めるよう種類を残す。直に開くと保存になり、中身は動かない）
//   名前は元のファイル名（日本語も。RFC 6266 の filename*・RFC 5987 の書き方）
export interface Served {
  contentType: string;
  disposition: string;
  /** 答えに付ける頭（content-type と content-disposition も入っている） */
  headers: Record<string, string>;
}
export interface ServeInput {
  /** 置いた時の種類（上げた人の言い分のことがある） */
  contentType: string;
  /** 保存する時の名前。空なら fallback */
  name?: string | null | undefined;
  fallback: string;
  /** 中身。渡せば頭の印も確かめる（置き場の期限つき URL へ送る大きい物は、中身を読まないので渡さない） */
  body?: Uint8Array;
  /** 開ける種類でも保存にする */
  download?: boolean | undefined;
}

const OCTET = "application/octet-stream";
const PDF = "application/pdf";
const starts = (b: Uint8Array, mark: readonly number[], at = 0): boolean => mark.every((v, i) => b[at + i] === v);
/** その場で開いてよい種類 → 保存する時の拡張子と、中身の頭の印 */
const OPENABLE: ReadonlyMap<string, { ext: string; is: (b: Uint8Array) => boolean }> = new Map([
  ["image/png", { ext: "png", is: (b: Uint8Array) => starts(b, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]) }],
  ["image/jpeg", { ext: "jpg", is: (b: Uint8Array) => starts(b, [0xff, 0xd8, 0xff]) }],
  ["image/gif", { ext: "gif", is: (b: Uint8Array) => starts(b, [0x47, 0x49, 0x46, 0x38]) }],
  [
    "image/webp",
    {
      ext: "webp",
      is: (b: Uint8Array) => starts(b, [0x52, 0x49, 0x46, 0x46]) && starts(b, [0x57, 0x45, 0x42, 0x50], 8),
    },
  ],
  // PDF の印は、読む側の決まりで頭の 1024 バイトの内に在ればよい
  [PDF, { ext: "pdf", is: (b: Uint8Array) => Buffer.from(b.subarray(0, 1024)).includes("%PDF-") }],
]);
/** 保存にするが、画面の img・video・audio が読めるよう種類は残す物（部品として読む時は保存の指定が効かず、中のスクリプトも動かない） */
const EMBEDDED = /^(image\/svg\+xml|(audio|video)\/[a-z0-9][a-z0-9.+-]{0,60})$/;
/** 置き場の外へ出る時に、種類を読み替えさせない・中の物を動かさない */
const NOSNIFF = { "x-content-type-options": "nosniff" } as const;
/** 直に開いても、スクリプト・外の読み込み・Kaname の住所の権限を持たせない。
 *  PDF には付けない（sandbox を付けるとブラウザの PDF の表示が開かない。PDF は種類を固定するので Kaname の画面としては動かない） */
const LOCKED = "default-src 'none'; style-src 'unsafe-inline'; sandbox";

const pct = (s: string): string =>
  encodeURIComponent(s).replace(/[!'()*]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`);
/** 保存する名前：道の区切り・置けない字・目に見えない制御の字（字の向きを逆にして拡張子を偽る物も）を外し、分かれた濁点をまとめる */
export function fileNameOf(name: string | null | undefined, fallback: string): string {
  const s = (name ?? "")
    .normalize("NFC")
    .replace(/[\p{Cc}\p{Cs}\p{Bidi_Control}]/gu, "")
    .replace(/[\\/:*?"<>|]/g, "_")
    .trim();
  return /[^._\s]/.test(s) ? s : fallback;
}
/** Content-Disposition。filename は古い読み手のための英数字だけの写し、filename* が元の名前 */
export function dispositionOf(kind: "inline" | "attachment", name: string): string {
  const ascii = name.replace(/[^\x20-\x7e]/g, "_").replace(/[%;]/g, "_");
  return `${kind}; filename="${ascii}"; filename*=UTF-8''${pct(name)}`;
}

/** 置き場の物の返し方を決める（ここ 1 か所） */
export function servedAs(o: ServeInput): Served {
  const claimed = o.contentType.split(";")[0]!.trim().toLowerCase();
  const known = OPENABLE.get(claimed);
  const open = known !== undefined && (o.body === undefined || known.is(o.body)) ? known : null;
  const contentType = open || EMBEDDED.test(claimed) ? claimed : OCTET;
  const name = fileNameOf(o.name, open ? `${o.fallback}.${open.ext}` : o.fallback);
  const disposition = dispositionOf(open && !o.download ? "inline" : "attachment", name);
  return {
    contentType,
    disposition,
    headers: {
      "content-type": contentType,
      "content-disposition": disposition,
      ...NOSNIFF,
      ...(contentType === PDF ? {} : { "content-security-policy": LOCKED }),
    },
  };
}
