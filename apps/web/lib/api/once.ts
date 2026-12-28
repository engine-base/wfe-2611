/** 読む口は 1 回だけ（失敗しても自分で呼び直さない・窓に戻っても読み直さない・G-16）。外枠と台帳が同じ決まりを使う */
export const ONCE = {
  retry: false,
  staleTime: Infinity,
  refetchOnWindowFocus: false,
  refetchOnReconnect: false,
} as const;
