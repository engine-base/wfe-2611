// 会社の設定の「DPA の雛形」の行（K-2063・D-217）：口 getWorkspaceDpa の答え → 行の字。状態を持たない関数だけ（@/ を読まない）。
//   答えに在るのは、会社に出ている版の雛形だけ（運営が置いただけの物は null で来る）
import { sizeText } from "../../F9/knowledge/upload-shape";

export interface WorkspaceDpa {
  version: number;
  file_name: string;
  size: number;
  released_at: string;
  url: string;
  expires_at: string;
}
export interface WorkspaceDpaAnswer {
  dpa: WorkspaceDpa | null;
}

const isObj = (v: unknown): v is Record<string, unknown> => v !== null && typeof v === "object" && !Array.isArray(v);

export function isWorkspaceDpa(d: unknown): d is WorkspaceDpaAnswer {
  if (!isObj(d)) return false;
  const t = d["dpa"];
  if (t === null) return true;
  return (
    isObj(t) &&
    typeof t["version"] === "number" &&
    typeof t["size"] === "number" &&
    typeof t["released_at"] === "string" &&
    typeof t["url"] === "string"
  );
}

/** 日本時間の「2026/12/27」 */
const dayText = (iso: string): string => {
  const t = new Date(Date.parse(iso) + 9 * 60 * 60 * 1000);
  return `${t.getUTCFullYear()}/${t.getUTCMonth() + 1}/${t.getUTCDate()}`;
};
/** 行の補足（「第 2 版 ・ 2026/12/27 公開 ・ PDF 1.2MB」） */
export const dpaDetail = (d: WorkspaceDpa): string =>
  `第 ${d.version} 版 ・ ${dayText(d.released_at)} 公開 ・ PDF ${sizeText(d.size)}`;

/** 開いてよい URL（http か https の署名つき）か */
export const canOpenDpa = (url: string): boolean => /^https?:\/\//.test(url);
