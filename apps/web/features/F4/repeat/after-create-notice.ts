// チケットを作った直後の知らせ（K-2022）を、開き直した詳細の頁へ渡す。
//   作る口の後は window.location.assign で詳細へ移るので、その場で出した知らせは人に見えないまま消える。
//   このタブの sessionStorage に置き、作ったチケットの詳細が 1 回だけ取り出して出す（頼む文の渡し方 features/F5/more/fills/talk.tsx と同じ形）
const KEY = "kaname.f4.repeat-after-create";

export interface AfterCreateNotice {
  title: string;
  description: string;
  /** くり返し・使うスキルを入れられなかった */
  failed: boolean;
}

/** 詳細へ渡す。このブラウザで保存できなければ偽（呼び手がその場で出す） */
export function putAfterCreateNotice(ticketId: string, notice: AfterCreateNotice): boolean {
  try {
    window.sessionStorage.setItem(KEY, JSON.stringify({ ticketId, ...notice }));
    return true;
  } catch (e) {
    console.warn("作った後の知らせを詳細へ渡せませんでした", e);
    return false;
  }
}

/** そのチケットの知らせを 1 回だけ取り出す（無ければ null） */
export function takeAfterCreateNotice(ticketId: string): AfterCreateNotice | null {
  try {
    const raw = window.sessionStorage.getItem(KEY);
    if (!raw) return null;
    const v = JSON.parse(raw) as { [K in keyof AfterCreateNotice | "ticketId"]?: unknown };
    if (v.ticketId !== ticketId) return null;
    window.sessionStorage.removeItem(KEY);
    if (typeof v.title !== "string" || typeof v.description !== "string") return null;
    return { title: v.title, description: v.description, failed: v.failed === true };
  } catch (e) {
    console.warn("作った後の知らせを読めませんでした", e);
    return null;
  }
}
