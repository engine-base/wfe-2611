// 運営の人を用意して、本物のログインの画面（/ops/login の「パスキーで入る」）から入れる手つき（K-2065）。
//   人と鍵の置き方は口の試験の土台（apps/api/test/features/F12/ops.harness.ts の makeOps・addPasskey・assertion）と同じ形。
//   あちらは vitest と口の中の部品を読むので、画面の試験からは読めない（形だけをここに持つ）。
//   台の住所は 127.0.0.1 で、ブラウザは IP の住所ではパスキーを出さない（WebAuthn の決まり）。だから端末の答え（navigator.credentials.get）だけを
//   試験の側で作った本物の署名（P-256）に替える。問いを出す口・署名を確かめる口・セッションを作る口は、どれも本物を通る（製品の認証は弱めない）
import { createHash, generateKeyPairSync, randomBytes, randomUUID, sign, type KeyObject } from "node:crypto";
import { expect, type Page } from "@playwright/test";
import { admin, agreeCurrentTerms, uniq, uniqEmail } from "./api";
import { expectArrived } from "./arrive";

/** 運営の会社（app.ops_tenant_id()） */
export const OPS_TENANT = "00000000-0000-4000-8000-000000000001";
const CAPS = ["inquiry", "peek", "money", "stop", "notice", "distribute", "plan_propose", "plan_decide", "ops_people"];

export interface OpsPerson {
  name: string;
  userId: string;
  memberId: string;
  credentialId: Buffer;
  privateKey: KeyObject;
}
/** 端末の答え（どれも base64url） */
interface DeviceAnswer {
  id: string;
  authenticatorData: string;
  clientDataJSON: string;
  signature: string;
  userHandle: string;
}

const sha256 = (b: Buffer | string): Buffer => createHash("sha256").update(b).digest();
const cborBytes = (b: Buffer): Buffer => Buffer.concat([Buffer.from([0x58, b.length]), b]);

async function opsScope(): Promise<string> {
  const [had] = await admin<{ id: string }>(
    "select id from scopes where tenant_id = $1 and deleted_at is null order by created_at limit 1",
    [OPS_TENANT],
  );
  if (had) return had.id;
  const [made] = await admin<{ id: string }>(
    "insert into scopes (tenant_id, name, ticket_prefix) values ($1, '運営の全体', '') returning id",
    [OPS_TENANT],
  );
  return made!.id;
}

/** できること 9 つを全部持つ運営の人（パスワードなし・パスキー 1 つ） */
export async function opsPerson(tag: string): Promise<OpsPerson> {
  const { privateKey, publicKey } = generateKeyPairSync("ec", { namedCurve: "prime256v1" });
  const jwk = publicKey.export({ format: "jwk" }) as { x: string; y: string };
  // COSE_Key { 1: 2 (EC2), 3: -7 (ES256), -1: 1 (P-256), -2: x, -3: y }
  const cose = Buffer.concat([
    Buffer.from([0xa5, 0x01, 0x02, 0x03, 0x26, 0x20, 0x01, 0x21]),
    cborBytes(Buffer.from(jwk.x, "base64url")),
    Buffer.from([0x22]),
    cborBytes(Buffer.from(jwk.y, "base64url")),
  ]);
  const name = `運営 ${tag} ${uniq()}`;
  const userId = randomUUID();
  const credentialId = randomBytes(32);
  await admin(
    `insert into kaname_auth."user" (id, name, email, "emailVerified", "createdAt", "updatedAt", "twoFactorEnabled")
     values ($1, $2, $3, true, now(), now(), false)`,
    [userId, name, uniqEmail()],
  );
  const [m] = await admin<{ id: string }>(
    "insert into members (tenant_id, scope_id, kind_id, display_name, auth_user_id) values ($1, $2, 'human', $3, $4) returning id",
    [OPS_TENANT, await opsScope(), name, userId],
  );
  await admin("insert into ops_members (tenant_id, member_id, caps) values ($1, $2, $3)", [OPS_TENANT, m!.id, CAPS]);
  await admin(
    `insert into kaname_auth.passkey (id, name, "publicKey", "userId", "credentialID", counter, "deviceType", "backedUp", transports, "createdAt")
     values ($1, '試験の鍵', $2, $3, $4, 0, 'singleDevice', false, 'internal', now())`,
    [randomUUID(), cose.toString("base64"), userId, credentialId.toString("base64url")],
  );
  await agreeCurrentTerms(userId);
  return { name, userId, memberId: m!.id, credentialId, privateKey };
}
/** 運営の人の行を外す（ほかの試験の「運営の人」の一覧に残さない） */
export const dropOps = (p: OpsPerson): Promise<unknown[]> =>
  admin("delete from ops_members where member_id = $1", [p.memberId]);

/** この頁の端末に、その人のパスキーが在る形にする（頁を開く前に 1 回） */
async function holdPasskey(page: Page, p: OpsPerson): Promise<void> {
  let counter = 0;
  const answer = (challenge: string, origin: string): DeviceAnswer => {
    const count = Buffer.alloc(4);
    count.writeUInt32BE(++counter); // 署名の回数は毎回進める
    const authData = Buffer.concat([sha256(new URL(origin).hostname), Buffer.from([0x05]), count]); // 触れた＋本人確認
    const client = Buffer.from(JSON.stringify({ type: "webauthn.get", challenge, origin, crossOrigin: false }));
    return {
      id: p.credentialId.toString("base64url"),
      authenticatorData: authData.toString("base64url"),
      clientDataJSON: client.toString("base64url"),
      signature: sign("sha256", Buffer.concat([authData, sha256(client)]), p.privateKey).toString("base64url"),
      userHandle: Buffer.from(p.userId).toString("base64url"),
    };
  };
  await page.exposeFunction("k2065PasskeyAnswer", answer);
  await page.addInitScript(() => {
    type Ask = (challenge: string, origin: string) => Promise<DeviceAnswer>;
    const ask = (window as unknown as { k2065PasskeyAnswer: Ask }).k2065PasskeyAnswer;
    const bytes = (s: string): ArrayBuffer => {
      const raw = atob(s.replace(/-/g, "+").replace(/_/g, "/"));
      return Uint8Array.from(raw, (c) => c.charCodeAt(0)).buffer;
    };
    const text = (b: BufferSource): string => {
      const view = b instanceof ArrayBuffer ? new Uint8Array(b) : new Uint8Array(b.buffer, b.byteOffset, b.byteLength);
      return btoa(String.fromCharCode(...view))
        .replace(/\+/g, "-")
        .replace(/\//g, "_")
        .replace(/=+$/, "");
    };
    const get = async (o: { publicKey: { challenge: BufferSource } }): Promise<unknown> => {
      const a = await ask(text(o.publicKey.challenge), window.location.origin);
      return {
        id: a.id,
        rawId: bytes(a.id),
        type: "public-key",
        authenticatorAttachment: "platform",
        getClientExtensionResults: () => ({}),
        response: {
          authenticatorData: bytes(a.authenticatorData),
          clientDataJSON: bytes(a.clientDataJSON),
          signature: bytes(a.signature),
          userHandle: bytes(a.userHandle),
        },
      };
    };
    if (typeof window.PublicKeyCredential !== "function")
      Object.defineProperty(window, "PublicKeyCredential", { value: function PublicKeyCredential() {} });
    Object.defineProperty(navigator, "credentials", { configurable: true, value: { get } });
  });
}

/** /ops/login で「パスキーで入る」を押し、開示資料の画面に着く。ログインの印を返す */
export async function enterOps(page: Page, p: OpsPerson): Promise<string> {
  await holdPasskey(page, p);
  expect((await page.goto("/ops/login?next=/ops/disclosure"))?.status(), "運営のログインが開ける").toBe(200);
  await expect(page.getByRole("heading", { level: 1, name: "運営のログイン", exact: true })).toBeVisible();
  await page.getByRole("button", { name: "パスキーで入る", exact: true }).click();
  await expectArrived(page, /\/ops\/disclosure$/, { message: "パスキーで入ると開示資料に着く" });
  await expect(page.getByRole("heading", { level: 1, name: "開示資料", exact: true })).toBeVisible();
  const token = await page.evaluate(() => window.localStorage.getItem("kaname.token"));
  if (!token) throw new Error("運営のログインの印が無い");
  return token;
}
