// 「ファイルを付ける」（K-2066）の口の作り物。画面ごとの作り物（mockThread・mockCreate・mockBodyEdit・mockTicketTalk など）を呼んだ後に重ねる（後に足した差し替えが先に効く）。
//   GET    /api/v1/attachments/settings        … getAttachmentRules
//   POST   /api/v1/attachments/uploads         … startAttachmentUpload → 上げ先（この頁の中の作り物の道）
//   PUT    /__k2066_upload/:n                  … 部分ごとに置く
//   POST   /__k2066_upload/:n/done             … 上げ終わり → { data: { attachment } }
//   GET    /api/v1(/portal)/attachments/:id/file … getAttachmentFile・getPortalAttachmentFile → 住所（作り物の道 /__k2066_file/:id）
//   DELETE /api/v1/tickets/:id/attachments/:id … removeTicketAttachment
//   固定の待ちは使わない（置く口は hold() で止め、返した関数を呼ぶと進む）。大きさ・数はどれも試験の中だけの見本
import { expect, type Locator, type Page, type Request, type Route } from "@playwright/test";

const MB = 1024 * 1024;
export const fileId = (n: number): string => `0193c5a0-0000-7000-8000-${(0xfa0000 + n).toString(16).padStart(12, "0")}`;
export interface FileView {
  id: string;
  name: string;
  mime: string;
  size: number;
  is_image: boolean;
}
export const viewOf = (n: number, name: string): FileView => ({
  id: fileId(n),
  name,
  mime: /\.png$/.test(name) ? "image/png" : "application/pdf",
  size: 1200,
  is_image: /\.png$/.test(name),
});
export const RULES = {
  max_bytes: 10 * MB,
  max_files: 5,
  blocked_extensions: ["exe", "js"],
  total_bytes_limit: null as number | null,
  total_bytes_used: 0,
  unattached_days: 7,
};
/** 1x1 の PNG */
const PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==",
  "base64",
);
export const file = (name: string, bytes = 1200) => ({
  name,
  mimeType: /\.png$/.test(name) ? "image/png" : "application/octet-stream",
  buffer: /\.png$/.test(name) ? PNG : Buffer.alloc(bytes, 1),
});

export interface Reply {
  status: number;
  body: unknown;
}
export interface FilesMock {
  rules: typeof RULES;
  /** 決まりを読んだ回数 */
  reads: number;
  starts: Record<string, unknown>[];
  /** 置いた部分（道と問い合わせ） */
  puts: string[];
  dones: number;
  /** 開く口に飛んだ道 */
  opens: string[];
  removes: string[];
  on: {
    start: () => Reply | null;
    put: () => Reply;
    open: () => Reply | null;
    remove: () => Reply;
  };
  /** 置く口の答えを止める。返した関数を呼ぶと進む */
  hold: () => () => void;
}

export async function mockFiles(page: Page): Promise<FilesMock> {
  const names = new Map<number, { name: string; size: number }>();
  let gate: Promise<void> = Promise.resolve();
  const m: FilesMock = {
    rules: { ...RULES },
    reads: 0,
    starts: [],
    puts: [],
    dones: 0,
    opens: [],
    removes: [],
    on: {
      start: () => null,
      put: () => ({ status: 200, body: {} }),
      open: () => null,
      remove: () => ({ status: 200, body: { data: { id: fileId(1) } } }),
    },
    hold: () => {
      let open = () => {};
      gate = new Promise<void>((r) => (open = r));
      return () => open();
    },
  };
  // 途中で取り消した頼みには答えられない（取り消しを見る試験で起きる）
  const reply = (route: Route, r: Reply) =>
    route
      .fulfill({
        status: r.status,
        headers: { "access-control-allow-origin": "*" },
        contentType: "application/json",
        body: JSON.stringify(r.body),
      })
      .catch(() => undefined);

  await page.route(/\/api\/v1\/(portal\/)?attachments\//, async (route: Route, req: Request) => {
    const p = new URL(req.url()).pathname;
    if (p === "/api/v1/attachments/settings") {
      m.reads++;
      return reply(route, { status: 200, body: { data: m.rules } });
    }
    if (p === "/api/v1/attachments/uploads" && req.method() === "POST") {
      const body = (req.postDataJSON() ?? {}) as Record<string, unknown>;
      m.starts.push(body);
      const refused = m.on.start();
      if (refused) return reply(route, refused);
      const n = m.starts.length;
      names.set(n, { name: String(body["name"]), size: Number(body["size"]) });
      return reply(route, {
        status: 201,
        body: {
          data: {
            upload_url: `/__k2066_upload/${n}?sig=x&chunk=${3 * MB}`,
            done_url: `/__k2066_upload/${n}/done`,
            expires_at: "2099-01-01T00:00:00Z",
            max_bytes: m.rules.max_bytes,
          },
        },
      });
    }
    const id = /attachments\/([^/]+)\/file$/.exec(p)?.[1];
    if (!id) return route.fallback();
    m.opens.push(p);
    return reply(
      route,
      m.on.open() ?? {
        status: 200,
        body: { data: { url: `/__k2066_file/${id}`, expires_at: "2099-01-01T00:00:00Z", name: "x", mime: "x" } },
      },
    );
  });
  await page.route(/\/api\/v1\/tickets\/[^/]+\/attachments\/[^/]+$/, async (route, req) => {
    if (req.method() !== "DELETE") return route.fallback();
    m.removes.push(new URL(req.url()).pathname);
    return reply(route, m.on.remove());
  });
  await page.route(/\/__k2066_upload\//, async (route, req) => {
    const u = new URL(req.url());
    const n = Number(u.pathname.split("/")[2]);
    if (u.pathname.endsWith("/done")) {
      m.dones++;
      const f = names.get(n) ?? { name: "", size: 0 };
      return reply(route, {
        status: 200,
        body: { data: { attachment: { id: fileId(n), name: f.name, mime: "application/octet-stream", size: f.size } } },
      });
    }
    m.puts.push(`${req.method()} ${u.pathname}${u.search}`);
    await gate;
    return reply(route, m.on.put());
  });
  // 開いた窓（別の頁）と、本文の画像（口の住所へ fetch で読む・lib/download-net）の両方が読む
  await page
    .context()
    .route(/\/__k2066_file\//, (route) =>
      route.fulfill({ contentType: "image/png", headers: { "access-control-allow-origin": "*" }, body: PNG }),
    );
  return m;
}

/** 選ぶ窓を開くボタンを押して、ファイルを渡す */
export async function choose(page: Page, press: () => Promise<void>, files: ReturnType<typeof file>[]): Promise<void> {
  const chooser = page.waitForEvent("filechooser");
  await press();
  await (await chooser).setFiles(files);
}
/** 会話の欄の「足す」→「資料・画像を付ける」 */
export const talkPlus = (page: Page, side: Page | Locator) => async (): Promise<void> => {
  await side.getByRole("button", { name: "足す", exact: true }).click();
  await page.getByRole("menuitem", { name: "資料・画像を付ける", exact: true }).click();
};
/** 落とす・貼り付ける：本物の手と同じ合図を送る */
export async function give(target: Locator, how: "drop" | "paste", names: readonly string[]): Promise<void> {
  await target.evaluate(
    (el, [kind, list]) => {
      const d = new DataTransfer();
      for (const n of list) d.items.add(new File([new Uint8Array(1200).fill(1)], n));
      const o = { bubbles: true, cancelable: true };
      if (kind === "paste") return void el.dispatchEvent(new ClipboardEvent("paste", { ...o, clipboardData: d }));
      el.dispatchEvent(new DragEvent("dragover", { ...o, dataTransfer: d }));
      el.dispatchEvent(new DragEvent("drop", { ...o, dataTransfer: d }));
    },
    [how, names] as const,
  );
}
/** 付けた物の名前を押すと、別の窓でその物の住所が開く */
export async function opensFile(page: Page, button: Locator, id: string): Promise<void> {
  const popup = page.waitForEvent("popup");
  await button.click();
  const tab = await popup;
  await expect.poll(() => tab.url()).toContain(`/__k2066_file/${id}`);
  await tab.close();
}
export const btn = (scope: Page | Locator, name: string): Locator => scope.getByRole("button", { name, exact: true });
/** 上げ終えた札（「外す」が出ている）になるまで待つ */
export const settled = (scope: Page | Locator, name: string): Promise<void> =>
  expect(btn(scope, `${name}を外す`)).toBeVisible();
