// スキル /ai/skills の下絵（K-2006）。元の下絵は無い：決める人の声（2026-12-27）から起こした案。
//   人とは別の AI の担い手は置かず、運営が管理して配るスキルを、自分のAI で使う・使わないを選ぶ所。
import { mockHref } from "@/features/V2/soon";
import type { V2Screen } from "@/features/V2/types";
import { SKILLS_ADMIN, SKILLS_DEFAULT, SKILLS_DENIED, SKILLS_EMPTY } from "./sample";
import { SKILLS_NEED_SERVICE, SKILLS_OFF, SKILLS_WS_OFF } from "./sample";
import { SkillsFlow } from "./flow";

export const SCREEN: V2Screen = {
  id: "skills",
  frame: "work",
  // スキルは「（名前）のAI」の中の頁：パンくずは「高本のAI › スキル」（終わりが題と同じ）・左のメニューは「高本のAI」・頭のタブは「スキル」がいまの場所。
  //   親の「高本のAI」は、下絵の中では会話（スレッド）の下絵へ（本体の道 /ai はログインが要る）
  crumbs: [{ label: "高本のAI", href: mockHref("clone-thread") }, { label: "スキル" }],
  states: [
    {
      key: "default",
      label: "左に運営が配っているスキル 8・右に選んだ 1 つ（メールを送る：使っている・承認が要る）",
      render: () => <SkillsFlow key="SKILLS_DEFAULT" init={SKILLS_DEFAULT} />,
    },
    {
      key: "off",
      label: "使っていないスキルを選んだ（見積の下書きを作る）",
      render: () => <SkillsFlow key="SKILLS_OFF" init={SKILLS_OFF} />,
    },
    {
      key: "need-service",
      label: "使うにはログイン情報を預ける事が要る（X に投稿する：まだ預けていない）",
      render: () => <SkillsFlow key="SKILLS_NEED_SERVICE" init={SKILLS_NEED_SERVICE} />,
    },
    {
      key: "admin",
      label: "管理者の見え方（「ワークスペースの全員に使わせない」の切り替えが出る）",
      render: () => <SkillsFlow key="SKILLS_ADMIN" init={SKILLS_ADMIN} />,
    },
    {
      key: "ws-off",
      label: "管理者が全員に使わせないにしたスキルを、メンバーが開いた（切り替えは押せない）",
      render: () => <SkillsFlow key="SKILLS_WS_OFF" init={SKILLS_WS_OFF} />,
    },
    {
      key: "empty",
      label: "運営がまだスキルを配っていない",
      render: () => <SkillsFlow key="SKILLS_EMPTY" init={SKILLS_EMPTY} />,
    },
    {
      key: "noaccess",
      label: "閲覧のみの人が開いた（自分のAI を持たない）",
      render: () => <SkillsFlow key="SKILLS_DENIED" init={SKILLS_DENIED} />,
    },
  ],
};
