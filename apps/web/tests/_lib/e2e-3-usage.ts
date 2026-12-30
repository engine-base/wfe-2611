// 端から端の試験（K-2068・並び P-27）：使った量（5 時間の枠・週の枠）と枠切れの試験で使う手つき。
//   使った量と枠切れは、本物の Bridge の輪が、偽の CLI（scripts/dev/fake-claude-demo.mjs）の出す本物と同じ形の知らせから読んで Kaname へ届ける。
//   数は CLI が決めるので、画面に出た値を読んで次の画面と照らす（数を決め打ちにしない）
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { expect, type Locator, type Page } from "@playwright/test";
import { mineOf, repliesOf } from "./agent-talk";
import { API } from "./api";
import { dockBox, dockTalk, showDock } from "./dock";
import { byMouse, dialog, button, type Press } from "./e2e-3";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "..", "..");

/** もうつないである PC の印で、本物の Bridge の輪を回す（CLI だけ偽物）。止めるのは返した関数。
 *  agent-bridge.ts の startAgentBridge は PC の Chromium の名乗りで接続コードを出すので、iPhone の画面でログインした人には使えない */
export function loopOf(sid: string): () => void {
  process.env["KANAME_CLAUDE_BIN"] = join(ROOT, "scripts/dev/fake-claude-demo.mjs");
  const fromLoop = createRequire(join(ROOT, "apps/bridge/dist/loop.js"));
  (fromLoop("./runner.js") as { forgetClaude: () => void }).forgetClaude();
  const { startLoop } = fromLoop("./loop.js") as {
    startLoop: (d: {
      apiBase: string;
      sessionId: () => string | null;
      health: () => Promise<unknown>;
      onChange: () => void;
      onGone: () => void;
      loginCheckHeadless?: boolean;
    }) => () => void;
  };
  return startLoop({
    apiBase: API,
    sessionId: () => sid,
    loginCheckHeadless: true,
    health: async () => [],
    onChange: () => undefined,
    onGone: () => undefined,
  });
}

/** 右のパネルの、自分の AI との会話を開く（つないだ PC が画面に出て、書けるようになるまで開き直す） */
export async function openTalk(page: Page, ai: string): Promise<void> {
  await expect(async () => {
    await page.goto("/approvals");
    await showDock(page, "ai");
    await expect(dockBox(page, ai)).toBeEnabled({ timeout: 3_000 });
  }, "PC をつなぐと書く欄が使える").toPass({ timeout: 45_000 });
}
/** 言葉を書いて、送るボタンで送る */
export async function say(page: Page, ai: string, text: string, press: Press = byMouse): Promise<void> {
  const talk = dockTalk(page);
  const box = dockBox(page, ai);
  await box.fill(text);
  await press(talk.locator('.k-aitalk-send[data-do="send"]'));
  await expect(box, "送ると欄が空になる").toHaveValue("");
  await expect(mineOf(talk).last()).toContainText(text);
}
export const answered = (page: Page): Promise<void> =>
  expect(repliesOf(dockTalk(page)).last(), "AI の答えが出る").toContainText(/請求のまとめ|資料を受け取りました/, {
    timeout: 45_000,
  });

/** 枠を使い切った 1 文（どの枠か・いつ戻るか）が会話に出て、書く欄は使える */
export async function quotaStopped(page: Page, ai: string): Promise<void> {
  const talk = dockTalk(page);
  await expect(talk, "どの枠を使い切ったか").toContainText("Claude の 5 時間の枠を使い切ったので止まりました", {
    timeout: 45_000,
  });
  await expect(talk, "いつ戻るか").toContainText(/\d{1,2}:\d{2} に戻ります/);
  await expect(dockBox(page, ai), "書く欄は使える").toBeEnabled();
}

export interface Percents {
  five: number;
  week: number;
}
/** 使った量の箱（5 時間の枠・週の枠）の数。どちらも帯と 1 行に同じ数が出ている */
export async function percentsOf(root: Page | Locator): Promise<Percents> {
  const one = async (name: string): Promise<number> => {
    const bar = root.getByRole("progressbar", { name: new RegExp(`^${name} \\d+%$`) });
    await expect(bar).toBeVisible();
    const n = Number(/(\d+)%$/.exec((await bar.getAttribute("aria-label")) ?? "")?.[1]);
    await expect(root.locator(`[data-percent="${n}"]`).filter({ hasText: name })).toContainText(`いま ${n}%`);
    return n;
  };
  return { five: await one("5 時間の枠"), week: await one("週の枠") };
}

/** 管理者がメンバーの 1 人の画面で「詳しく」を開いて読む。届いた値が出るまで開き直す */
export async function memberUsage(
  page: Page,
  memberId: string,
  short: string,
  press: Press,
  want: (p: Percents) => boolean,
): Promise<Percents> {
  const reads: Percents[] = [];
  await expect(async () => {
    await page.goto(`/members/${memberId}`);
    const line = page.getByText(/^5 時間の枠は いま \d+%$/);
    await expect(line).toBeVisible({ timeout: 5_000 });
    const n = Number(/(\d+)%/.exec(await line.innerText())?.[1]);
    await press(button(page.locator("li.k-set-row").filter({ has: line }), "詳しく"));
    const d = dialog(page, `${short}さんの使った量`);
    await expect(d).toContainText("最後に届いた値");
    const read = await percentsOf(d);
    expect(read.five, "行の 1 行と小窓の数が同じ").toBe(n);
    expect(want(read), `届いた値（${read.five}%・${read.week}%）`).toBe(true);
    reads.push(read);
  }).toPass({ timeout: 60_000 });
  return reads.at(-1)!;
}
