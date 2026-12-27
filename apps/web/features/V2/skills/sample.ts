// スキル /ai/skills の仮の値（K-2006）。顧客は ENGINE BASE・見ている人は 高本 聖斗（自分のAI は「高本のAI」）。
//   スキルの名前は下絵で共通（チケットを作る・チケットを直す・メールを送る・見積の下書きを作る・請求書を作る・台帳に入れる・問い合わせに一次返信する・X に投稿する）。
import type { SkillView, SkillsViewProps } from "./views";

/** 本番の「預けたログイン情報」（自分の設定）。外部サービスをつなぐ画面は Kaname に置かない（決める人 2026-12-27） */
const CREDENTIALS_HREF = "/settings/credentials";

const SKILLS: readonly SkillView[] = [
  {
    id: "ticket-create",
    name: "チケットを作る",
    desc: "話した事や届いた依頼から、チケットを作って担当と期限を入れる",
    on: true,
    out: "none",
    does: "会話・届いた依頼・打ち合わせの控えから、やる事をチケットにします。題名・担当・期限・確認項目を入れ、元になった話をチケットに残します。",
    version: "第 4 版",
    dealtAt: "2026/12/01",
    recent: [
      { id: "r1", title: "あおば商店 1 月分の見積を出す", note: "12/26 09:05 · 打ち合わせの控えから作った" },
      { id: "r2", title: "みなと工業 保守の更新を確かめる", note: "12/25 17:40 · 届いた依頼から作った" },
      { id: "r3", title: "年末の請求の締めを確かめる", note: "12/24 10:12 · 会話から作った" },
    ],
  },
  {
    id: "ticket-edit",
    name: "チケットを直す",
    desc: "進んだ事に合わせて、チケットの中身・段階・確認項目を直す",
    on: true,
    out: "none",
    does: "仕事が進んだら、チケットの本文・段階・確認項目を今の形に直します。直した所は履歴に残り、前の形に戻せます。",
    version: "第 3 版",
    dealtAt: "2026/11/18",
    recent: [
      { id: "r1", title: "あおば商店 12 月分の請求書", note: "12/26 06:42 · 段階を「承認待ち」にした" },
      { id: "r2", title: "発注ナビ 新着の取り込み", note: "12/25 06:31 · 確認項目を 2 つ済みにした" },
    ],
  },
  {
    id: "mail-send",
    name: "メールを送る",
    desc: "チケットの中身からメールを書き、承認されたら送る",
    on: true,
    out: "approval",
    does: "チケットの中身と相手とのやりとりから、メールの下書きを作ります。下書きは承認待ちに並び、人が承認したら送ります。送った文はチケットに残ります。",
    service: { name: "Google Workspace", linked: true, href: CREDENTIALS_HREF },
    version: "第 5 版",
    dealtAt: "2026/12/10",
    recent: [
      { id: "r1", title: "みなと工業 商談の後のお礼", note: "12/26 09:12 · 承認されて送った" },
      { id: "r2", title: "あおば商店 納期の確かめ", note: "12/25 15:20 · 承認待ち" },
      { id: "r3", title: "ひかり設計 打ち合わせの日取り", note: "12/24 11:02 · 差し戻されて直した" },
    ],
    href: "?state=default",
  },
  {
    id: "estimate-draft",
    name: "見積の下書きを作る",
    desc: "聞き取りの控えから作業を並べ、単価を当てて見積の下書きを作る",
    on: false,
    out: "none",
    does: "聞き取りの控えから作業を並べ、ワークスペースの単価を当てて見積の下書きを作ります。下書きはチケットに付くだけで、相手には出ません。相手に送る時は「メールを送る」のスキルで承認を通ります。",
    version: "第 2 版",
    dealtAt: "2026/11/05",
    recent: [],
    href: "?state=off",
  },
  {
    id: "invoice-create",
    name: "請求書を作る",
    desc: "納品になった仕事の請求書を作り、承認されたら出す",
    on: true,
    out: "approval",
    does: "納品になったチケットから、請求書を会計ソフトに作ります。出す前に承認待ちに並び、人が承認したら相手に出します。",
    service: { name: "freee", linked: true, href: CREDENTIALS_HREF },
    version: "第 3 版",
    dealtAt: "2026/11/18",
    recent: [
      { id: "r1", title: "あおば商店 12 月分の請求書", note: "12/26 06:42 · 承認待ち" },
      { id: "r2", title: "みなと工業 11 月分の請求書", note: "12/01 06:40 · 承認されて出した" },
    ],
  },
  {
    id: "ledger-add",
    name: "台帳に入れる",
    desc: "チケットで分かった事（顧客・案件・入金）を台帳に書く",
    on: true,
    out: "none",
    does: "チケットを進める中で分かった事を、台帳の行に書きます。どのチケットから書いたかが行に残ります。",
    version: "第 3 版",
    dealtAt: "2026/11/18",
    recent: [
      { id: "r1", title: "入金の照合（12/26）", note: "12/26 06:31 · 入金 2 件を書いた" },
      { id: "r2", title: "発注ナビ 新着の取り込み", note: "12/25 06:31 · 案件 3 件を書いた" },
    ],
  },
  {
    id: "inquiry-reply",
    name: "問い合わせに一次返信する",
    desc: "届いた問い合わせを読み、分かる範囲の返信を書いて承認を求める",
    on: true,
    out: "approval",
    does: "届いた問い合わせをチケットにして、ナレッジと前のやりとりから分かる範囲の返信を書きます。返信は承認待ちに並び、人が承認したら送ります。",
    service: { name: "Google Workspace", linked: true, href: CREDENTIALS_HREF },
    version: "第 2 版",
    dealtAt: "2026/12/10",
    recent: [{ id: "r1", title: "料金についての問い合わせ（ひかり設計）", note: "12/25 13:08 · 承認されて送った" }],
  },
  {
    id: "x-post",
    name: "X に投稿する",
    desc: "チケットで決めた文を、承認されたら X に投稿する",
    on: false,
    out: "approval",
    does: "チケットで決めた文と画像を、X に投稿します。投稿の前に承認待ちに並び、人が承認したら投稿します。",
    service: { name: "X（旧 Twitter）", linked: false, href: CREDENTIALS_HREF },
    version: "第 1 版",
    dealtAt: "2026/12/20",
    recent: [],
    href: "?state=need-service",
  },
];

/** 最初の状態：使っているスキル（メールを送る）を選んだ所 */
export const SKILLS_DEFAULT: SkillsViewProps = {
  aiName: "高本のAI",
  skills: SKILLS,
  selectedId: "mail-send",
  mview: "list",
  backHref: "?state=default",
};

/** 使っていないスキル（見積の下書きを作る）を選んだ所 */
export const SKILLS_OFF: SkillsViewProps = { ...SKILLS_DEFAULT, selectedId: "estimate-draft", mview: "detail" };

/** 使うにはログイン情報を預ける事が要るスキル（X に投稿する）を選んだ所 */
export const SKILLS_NEED_SERVICE: SkillsViewProps = { ...SKILLS_DEFAULT, selectedId: "x-post", mview: "detail" };

/** 管理者の見え方：「ワークスペースの全員に使わせない」の切り替えが出る */
export const SKILLS_ADMIN: SkillsViewProps = { ...SKILLS_DEFAULT, admin: true };

/** 管理者が全員に使わせないにしたスキルを、メンバーが開いた所（切り替えは押せない） */
export const SKILLS_WS_OFF: SkillsViewProps = {
  ...SKILLS_DEFAULT,
  skills: SKILLS.map((s) =>
    s.id === "x-post"
      ? { ...s, wsOff: true, service: { name: "X（旧 Twitter）", linked: true, href: CREDENTIALS_HREF } }
      : s,
  ),
  selectedId: "x-post",
  mview: "detail",
};

/** 運営がまだ配っていない */
export const SKILLS_EMPTY: SkillsViewProps = { ...SKILLS_DEFAULT, skills: [] };

/** 閲覧のみの人（自分のAI を持たない） */
export const SKILLS_DENIED: SkillsViewProps = { ...SKILLS_EMPTY, denied: true };
