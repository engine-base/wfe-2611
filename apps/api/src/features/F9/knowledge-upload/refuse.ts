// ナレッジのアップロードの断り（K-2034）。番号の字は正本 07_qa/test-specs/errors.d/K-2034.json。
//   画面は番号で字を引き、無ければこの message を出す。ログに名前を出さない
/** 体 { error, code, message }。番号は E-KNW-130（大きい）・131（実行できる形式）・132（空・大きさが違う）・133（同時に多すぎる） */
export type UploadCode = "E-KNW-130" | "E-KNW-131" | "E-KNW-132" | "E-KNW-133";

const TEXT: Readonly<Record<UploadCode, { error: string; message: string }>> = {
  "E-KNW-130": { error: "too_large", message: "ファイルが大きすぎます。分けるか、小さくしてから選んでください" },
  "E-KNW-131": { error: "unsupported_media_type", message: "実行できる形式のファイルはアップロードできません" },
  "E-KNW-132": { error: "invalid", message: "ファイルを受け取れませんでした。もう一度選んでください" },
  "E-KNW-133": {
    error: "conflict",
    message: "同時にアップロードできる数を超えました。終わってから、もう一度押してください",
  },
};
export function refusal(code: UploadCode): { error: string; code: UploadCode; message: string } {
  return { ...TEXT[code], code };
}
