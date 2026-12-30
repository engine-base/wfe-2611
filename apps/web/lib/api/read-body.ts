// 口の答えの体を JSON で読む（呼び手 call・client・auth/ext が共通で使う・K-2069）。
//   体の無い答え・JSON でない答えは empty（既定 {}）。
//   成功の答え（2xx）の体が途中で切れた時は、届かなかったのと同じ失敗として投げる。{} にすると、呼ぶ側が「成功したのに中身が無い」形を読んで画面ごと落ちる
//   （読み込みの途中で頁を移った iPhone の登録の画面・回 52715527600）
const notJson = (e: unknown): boolean => (e as { name?: unknown } | null)?.name === "SyntaxError";

export async function readBody(res: Response, empty: Record<string, unknown> = {}): Promise<Record<string, unknown>> {
  try {
    return (await res.json()) as Record<string, unknown>;
  } catch (e) {
    if (res.ok && !notJson(e)) throw e;
    return empty;
  }
}
