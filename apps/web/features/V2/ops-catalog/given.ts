// 運営：配るもの の見本のうち、スキルを「どのプランに配っているか」の所だけ（K-2011）。値だけ（画面も置き場も持たない・ほかの見本を読まない）。
//   スキルの一覧の見本（sample.ts）と、プランの見本（features/V2/plans-sample.ts の「スキル」の数と「配るもの」の字）が、同じこの並びを読む：
//   プランの側の数を手で書かず、ここから数える（スキルを足す・配るプランを変えると、両方の画面の数が一緒に替わる）。
//   目標の立て方の型も、ここではスキルの 1 つ（決める人 2026-12-27「目標スキルとスキルを別々にする必要はない」）。タグ「目標」（id は goal）が付いているだけ
import type { AbilityState, PlanKey } from "./abilities";

export const EVERY_PLAN: readonly PlanKey[] = ["free", "team", "business"];
export const PAID_PLAN: readonly PlanKey[] = ["team", "business"];
export const TOP_PLAN: readonly PlanKey[] = ["business"];

/** 目標の立て方の型に付けるタグの id（タグのマスター tags.ts の 1 つ。名前「目標」と色はマスターで変えられる） */
export const GOAL_TAG_ID = "goal";

/** スキルの 1 行のうち、配る先を数えるのに要る所 */
export interface GivenSkill {
  id: string;
  name: string;
  state: AbilityState;
  plans: readonly PlanKey[];
  /** 付いているタグの id */
  tags: readonly string[];
  /** 使えるテンプレの id（テンプレの見本 template-sample.ts の id。テンプレの側の「使っているスキル」は、ここから作る） */
  templates: readonly string[];
}

export const GIVEN_SKILLS: readonly GivenSkill[] = [
  {
    id: "ticket-new",
    name: "チケットを作る",
    state: "live",
    plans: EVERY_PLAN,
    tags: ["sales", "ticket"],
    templates: [],
  },
  { id: "ticket-edit", name: "チケットを直す", state: "live", plans: EVERY_PLAN, tags: ["ticket"], templates: [] },
  {
    id: "ledger-add",
    name: "台帳に入れる",
    state: "broken",
    plans: EVERY_PLAN,
    tags: ["ledger", "sales"],
    templates: [],
  },
  {
    id: "mail-send",
    name: "メールを送る",
    state: "live",
    plans: EVERY_PLAN,
    tags: ["mail", "outward"],
    templates: ["t2"],
  },
  {
    id: "quote-draft",
    name: "見積の下書きを作る",
    state: "draft",
    plans: PAID_PLAN,
    tags: ["quote", "sales"],
    templates: [],
  },
  {
    id: "invoice-new",
    name: "請求書を作る",
    state: "live",
    plans: EVERY_PLAN,
    tags: ["invoice", "outward"],
    templates: ["t1"],
  },
  {
    id: "inquiry-reply",
    name: "問い合わせに一次返信する",
    state: "live",
    plans: PAID_PLAN,
    tags: ["inquiry", "outward"],
    templates: [],
  },
  { id: "x-post", name: "X に投稿する", state: "stopped", plans: TOP_PLAN, tags: ["pr", "outward"], templates: [] },
  {
    id: "goal-sales-dev",
    name: "営業目標（受託開発）",
    state: "live",
    plans: PAID_PLAN,
    tags: [GOAL_TAG_ID, "ind-dev"],
    templates: [],
  },
  {
    id: "goal-sales-food",
    name: "営業目標（飲食）",
    state: "live",
    plans: TOP_PLAN,
    tags: [GOAL_TAG_ID, "ind-food"],
    templates: [],
  },
  {
    id: "goal-due-make",
    name: "納期を守る（制作）",
    state: "live",
    plans: PAID_PLAN,
    tags: [GOAL_TAG_ID, "ind-make"],
    templates: [],
  },
];

/** 見本の 1 行を id で引く。無い id は見本の書き間違いなので、その場で止める */
export function givenOf(id: string): GivenSkill {
  const row = GIVEN_SKILLS.find((s) => s.id === id);
  if (!row) throw new Error(`given.ts に無いスキルの id です: ${id}`);
  return row;
}

/** タグ「目標」が付いたスキルか */
export const isGoalSkill = (s: Pick<GivenSkill, "tags">): boolean => s.tags.includes(GOAL_TAG_ID);

/** そのプランに配っているスキル（配っている物と、止まっている物。下書きと止めた物は数えない） */
export function givenSkills(plan: PlanKey): readonly GivenSkill[] {
  return GIVEN_SKILLS.filter((s) => (s.state === "live" || s.state === "broken") && s.plans.includes(plan));
}
