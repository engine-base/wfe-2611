// カードの番号・有効期限・コードの欄（決済の会社の埋め込みの部品）の読み込みと呼び方（K-2043・D-206）。
//   番号はこの部品の中から決済の会社へ直に行き、Kaname の画面の値にもサーバーにも来ない。この画面が持つのは「そろったか・誤りの種類・ブランド・下 4 桁・期限」だけ。
//   新しい依存を足さず、決済の会社が配る script をこの画面の時だけ読み込む（読み込める先は lib/security-headers.ts の CARD_PATH の道だけ）。
//   決済の会社の口（サーバー側）を呼ぶのは packages/billing だけ。ここはブラウザの部品の呼び方だけを持つ
const SCRIPT = "https://js.stripe.com/endive/stripe.js";
const LOAD_MS = 20_000;

export type EmbedField = "number" | "expiry" | "cvc";
export interface EmbedChange {
  empty: boolean;
  complete: boolean;
  error?: { code?: string };
}
export interface EmbedElement {
  mount: (box: HTMLElement) => void;
  unmount: () => void;
  update: (o: { disabled?: boolean; style?: object }) => void;
  on(event: "change", fn: (e: EmbedChange) => void): void;
  on(event: "ready" | "loaderror", fn: () => void): void;
}
interface Failure {
  type?: string;
  code?: string;
}
interface MethodAnswer {
  error?: Failure;
  paymentMethod?: { id: string; card?: { brand: string; last4: string; exp_month: number; exp_year: number } };
}
interface SetupAnswer {
  error?: Failure;
  setupIntent?: { id: string; status: string };
}
interface EmbedApi {
  elements: (o: { locale: string }) => { create: (type: string, o: object) => EmbedElement };
  createPaymentMethod: (o: {
    type: "card";
    card: EmbedElement;
    billing_details: { name: string };
  }) => Promise<MethodAnswer>;
  confirmCardSetup: (secret: string, o: { payment_method: string }) => Promise<SetupAnswer>;
}
type EmbedFactory = (publishableKey: string, o: { locale: string }) => EmbedApi;
const factoryNow = (): EmbedFactory | undefined => (window as unknown as { Stripe?: EmbedFactory }).Stripe;

let loading: Promise<EmbedFactory> | null = null;
function loadFactory(): Promise<EmbedFactory> {
  const have = factoryNow();
  if (have) return Promise.resolve(have);
  loading ??= new Promise<EmbedFactory>((resolve, reject) => {
    const tag = document.createElement("script");
    const stop = () => {
      clearTimeout(timer);
      tag.remove();
      loading = null; // 次に押した時に読み直せる
      reject(new Error("card_fields_unavailable"));
    };
    const timer = setTimeout(stop, LOAD_MS);
    tag.src = SCRIPT;
    tag.async = true;
    tag.onerror = stop;
    tag.onload = () => {
      const got = factoryNow();
      if (!got) return stop();
      clearTimeout(timer);
      resolve(got);
    };
    document.head.append(tag);
  });
  return loading;
}

export interface CardEmbed {
  elements: Record<EmbedField, EmbedElement>;
  api: EmbedApi;
}
const TYPE: Record<EmbedField, string> = { number: "cardNumber", expiry: "cardExpiry", cvc: "cardCvc" };
const PLACEHOLDER: Record<EmbedField, string> = { number: "1234 5678 9012 3456", expiry: "12/28", cvc: "123" };

/** 欄を作る（まだ画面には置かない） */
export async function openCardEmbed(publishableKey: string): Promise<CardEmbed> {
  const api = (await loadFactory())(publishableKey, { locale: "ja" });
  const kit = api.elements({ locale: "ja" });
  const make = (f: EmbedField) =>
    kit.create(TYPE[f], { placeholder: PLACEHOLDER[f], ...(f === "number" ? { disableLink: true } : {}) });
  return { api, elements: { number: make("number"), expiry: make("expiry"), cvc: make("cvc") } };
}

/** 登録できたカード（番号は無い） */
export interface EnteredCard {
  setupId: string;
  brand: string;
  last4: string;
  /** 「MM/YY」 */
  expiry: string;
}
export type EnterResult =
  | { ok: true; card: EnteredCard }
  /** declined＝カード会社に断られた／unverified＝本人確認が終わらなかった／down＝つながらない・その他 */
  | { ok: false; why: "declined" | "unverified" | "down" };

const failed = (e: Failure | undefined): EnterResult => {
  if (e?.code === "setup_intent_authentication_failure") return { ok: false, why: "unverified" };
  return { ok: false, why: e?.type === "card_error" ? "declined" : "down" };
};

/** 欄のカードを、決済の会社へ直に登録する（本人確認の小窓は決済の会社の部品が開く） */
export async function enterCard(embed: CardEmbed, clientSecret: string, name: string): Promise<EnterResult> {
  try {
    const made = await embed.api.createPaymentMethod({
      type: "card",
      card: embed.elements.number,
      billing_details: { name },
    });
    const method = made.paymentMethod;
    if (made.error || !method?.card) return failed(made.error);
    const done = await embed.api.confirmCardSetup(clientSecret, { payment_method: method.id });
    if (done.error || !done.setupIntent) return failed(done.error);
    if (done.setupIntent.status !== "succeeded") return { ok: false, why: "unverified" };
    const { brand, last4, exp_month, exp_year } = method.card;
    return {
      ok: true,
      card: {
        setupId: done.setupIntent.id,
        brand,
        last4,
        expiry: `${String(exp_month).padStart(2, "0")}/${String(exp_year).slice(-2)}`,
      },
    };
  } catch {
    return { ok: false, why: "down" };
  }
}
