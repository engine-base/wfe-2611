// 圧縮ファイル（.zip）の中のファイルを読む（K-2011）。値を受けて新しい値を返すだけ（画面も置き場も持たない）。
//   使う所：テンプレのファイル（.docx・.xlsx・.pptx は、中が .zip）と、スキルの一式（スキル名のフォルダを .zip にした物）。
//   新しい依存は足さない：並び（終わりの目次）は自分で読み、縮めてある中身はブラウザの DecompressionStream で戻す。
//   読めない物（.zip でない・壊れている・知らない縮め方・大きすぎる）は、訳の字を持った誤りを投げる（飲み込まない）
/** 読める大きさの上限（戻した後の 1 つのファイル）。下見で大きな物を開いて固まらないようにする */
const MAX_ENTRY = 20 * 1024 * 1024;
const SIG_END = 0x06054b50;
const SIG_DIR = 0x02014b50;
const SIG_LOCAL = 0x04034b50;

export interface ZipEntry {
  /** フォルダも含めた名前（「invoice-new/SKILL.md」） */
  name: string;
  /** 戻した後の大きさ（バイト） */
  size: number;
  /** 中身（バイトの並び） */
  bytes: () => Promise<Uint8Array>;
  /** 中身（UTF-8 の字） */
  text: () => Promise<string>;
}

export class ZipError extends Error {}

/** 終わりの目次の場所（終わりから探す。後ろに付く説明の字は 65,535 バイトまで） */
function endOf(view: DataView): number {
  const from = Math.max(0, view.byteLength - 22 - 0xffff);
  for (let at = view.byteLength - 22; at >= from; at -= 1) {
    if (view.getUint32(at, true) === SIG_END) return at;
  }
  throw new ZipError("圧縮ファイル（.zip）として読めませんでした");
}

async function inflate(data: Uint8Array): Promise<Uint8Array> {
  if (typeof DecompressionStream === "undefined") {
    throw new ZipError("このブラウザでは、圧縮ファイルの中を開けません");
  }
  const stream = new Blob([data.slice()]).stream().pipeThrough(new DecompressionStream("deflate-raw"));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

/** .zip の中のファイルの並び（フォルダだけの行は除く）。中身は、要る時に戻す */
export function readZip(buffer: ArrayBuffer): ZipEntry[] {
  const view = new DataView(buffer);
  if (view.byteLength < 22) throw new ZipError("圧縮ファイル（.zip）として読めませんでした");
  const end = endOf(view);
  const count = view.getUint16(end + 10, true);
  const names = new TextDecoder("utf-8");
  const entries: ZipEntry[] = [];
  let at = view.getUint32(end + 16, true);
  for (let i = 0; i < count; i += 1) {
    if (at + 46 > view.byteLength || view.getUint32(at, true) !== SIG_DIR) {
      throw new ZipError("圧縮ファイルの目次が壊れています");
    }
    const method = view.getUint16(at + 10, true);
    const packed = view.getUint32(at + 20, true);
    const size = view.getUint32(at + 24, true);
    const nameLen = view.getUint16(at + 28, true);
    const extraLen = view.getUint16(at + 30, true);
    const noteLen = view.getUint16(at + 32, true);
    const local = view.getUint32(at + 42, true);
    const name = names.decode(new Uint8Array(buffer, at + 46, nameLen));
    at += 46 + nameLen + extraLen + noteLen;
    if (name.endsWith("/")) continue;
    const bytes = async (): Promise<Uint8Array> => {
      if (size > MAX_ENTRY) throw new ZipError(`${name} は大きすぎて開けません`);
      if (local + 30 > view.byteLength || view.getUint32(local, true) !== SIG_LOCAL) {
        throw new ZipError(`${name} を読めませんでした`);
      }
      const start = local + 30 + view.getUint16(local + 26, true) + view.getUint16(local + 28, true);
      const raw = new Uint8Array(buffer, start, packed);
      if (method === 0) return raw.slice();
      if (method === 8) return inflate(raw);
      throw new ZipError(`${name} は、知らない縮め方で入っています`);
    };
    entries.push({ name, size, bytes, text: async () => new TextDecoder("utf-8").decode(await bytes()) });
  }
  return entries;
}
