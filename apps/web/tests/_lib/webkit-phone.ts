// iPhone の形の WebKit で画面を開く手つき（K-2065）。使い方は tests/k/k2065-iphone.spec.ts：
//   ファイルの頭で test.use(PHONE)、beforeAll で readyWebkit()、beforeEach で openHttp(context)
//   ① readyWebkit：CI の台には chromium しか入っていないので、Playwright 自身の命令で今の版の WebKit を入れる（無料・外の台は使わない）。
//      環境変数 CI がある時だけ流す（手元では入れない）。入れられなければ投げる＝試験を飛ばさず赤にする
//   ② openHttp：製品の頁の決まり（lib/security-headers.ts の upgrade-insecure-requests）は、部品と口への頼みを全部 https に替えさせる。
//      Chromium は 127.0.0.1 を例外にするが WebKit はしないので、http の台では画面の部品が 1 つも読めない。
//      試験の中だけ、頁の答えの頭からこの 1 項と HSTS を外す。ほかの決まり（nonce・connect-src など）と認証はそのまま。本番は https なので当たらない
//   ログインの印は Bearer（localStorage）で、cookie を使わない。http の WebKit に Secure の cookie が付かない違いは、この試験には出ない
import { execFile } from "node:child_process";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { devices, type BrowserContext } from "@playwright/test";

const IPHONE = "iPhone 17";
/** test.use に渡す形。service worker は頁の答えの差し替えを飛ばすので止める */
export const PHONE = { ...devices[IPHONE], serviceWorkers: "block" as const };
/** 入れるのを待つ上限（ミリ秒）。beforeAll の待ちはこれより長くする */
export const INSTALL_MS = 8 * 60_000;

/** 1 回目を見切る時（ミリ秒）。普段は 30〜80 秒で入る。遅い時は、残りの時間で別の配り元から続きを入れる（合わせて INSTALL_MS・K-2072） */
const FIRST_MS = 120_000;

const run = (cmd: string, args: string[], timeout: number): Promise<void> =>
  new Promise((ok, ng) => {
    execFile(cmd, args, { timeout, maxBuffer: 32 * 1024 * 1024 }, (e, out, err) =>
      e ? ng(new Error(`${e.message}\n${out.slice(-2000)}\n${err.slice(-4000)}`)) : ok(),
    );
  });

const failure = (p: Promise<void>): Promise<string> =>
  p.then(
    () => "",
    (e: unknown) => String(e),
  );

const install = (timeout: number): Promise<string> =>
  failure(run("pnpm", ["exec", "playwright", "install", "--with-deps", "webkit"], timeout));

/** 時間切れで止まるのは pnpm だけで、管理者の役で動く apt は残り、鍵を握ったまま次の入れ直しも次の試験も断らせる。
 *  残りを止め、途中の包みを整える（取り寄せ済みの分は apt が残していて、続きから使う） */
async function clearApt(): Promise<string> {
  await failure(run("sudo", ["-n", "pkill", "-x", "apt-get|dpkg"], 10_000)); // 残りが無い時も 1 で終わる
  return failure(run("sudo", ["-n", "dpkg", "--configure", "-a"], 30_000));
}

/** 台は、近い写し（azure.archive.ubuntu.com）から先に取り寄せる。そこが遅い台では、つなぎ直しても遅い（1 秒 0.1 MB ほど・要るのは約 200 MB）。
 *  一覧からその写しを外し、次に書いてある Ubuntu の元の配り元から取らせる。包みの署名の確かめは変わらない。ほかの配り元が無ければ外さない */
const otherMirror = (): Promise<string> =>
  failure(
    run(
      "sudo",
      ["-n", "sh", "-c", 'f=/etc/apt/apt-mirrors.txt; grep -qv "azure" "$f" && sed -i "/azure/d" "$f"'],
      10_000,
    ),
  );

/** 2 回まで入れる。どちらも入らなければ、2 回分の理由を返す */
async function installTwice(): Promise<string> {
  const until = Date.now() + INSTALL_MS;
  const first = await install(FIRST_MS);
  if (!first) return "";
  const cleared = [await clearApt(), await otherMirror()].filter(Boolean).join("\n");
  console.warn(`WebKit の 1 回目が入らないので、別の配り元から入れる：${first.split("\n")[0]}`);
  const second = await install(until - Date.now());
  if (!second) return "";
  return [first, cleared, second, await clearApt()].filter(Boolean).join("\n--\n");
}

/** WebKit を 1 回だけ入れる。赤の後は試験の担い手（worker）が作り直されて beforeAll がもう 1 度流れるので、
 *  結末を流している親（ppid）ごとのファイルに残し、入れ直しも、失敗の待ち直しもしない */
export async function readyWebkit(): Promise<void> {
  if (!process.env["CI"]) return;
  const mark = join(process.env["RUNNER_TEMP"] ?? tmpdir(), `k2065-webkit-${process.ppid}`);
  if (!existsSync(mark)) {
    writeFileSync(mark, await installTwice());
  }
  const why = readFileSync(mark, "utf8");
  if (why) throw new Error(`WebKit を入れられなかった（iPhone の形の試験は飛ばさず赤にする）：${why}`);
}

const HTTPS_ONLY = /;?\s*upgrade-insecure-requests\s*(?=;|$)/gi;
/** 差し替えた体には合わない頭（route.fetch が体を開いて渡すため）と、https だけにする頭 */
const DROP = new Set(["content-encoding", "content-length", "transfer-encoding", "strict-transport-security"]);

/** この文脈で開く頁の答えから、https に替えさせる決まりだけを外す（移しの答えはそのまま通す） */
export async function openHttp(context: BrowserContext, base: string): Promise<void> {
  const { origin } = new URL(base);
  if (!origin.startsWith("http://")) return;
  await context.route(
    (u) => u.origin === origin,
    async (route) => {
      if (route.request().resourceType() !== "document") return route.fallback();
      const res = await route.fetch({ maxRedirects: 0 });
      if (res.status() >= 300 && res.status() < 400) return route.continue(); // WebKit は 3xx を作って返せない
      const headers = Object.fromEntries(
        Object.entries(res.headers())
          .filter(([k]) => !DROP.has(k.toLowerCase()))
          .map(([k, v]) => [k, k.toLowerCase() === "content-security-policy" ? v.replace(HTTPS_ONLY, "") : v]),
      );
      return route.fulfill({ status: res.status(), headers, body: await res.body() });
    },
  );
}
