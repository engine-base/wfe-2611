import { redirect } from "next/navigation";

// 配るもの（K-991）。ひな形へ送る（K-2016・K-2028：プランは配るものの外に出たので、配るものの入口はひな形。操作・ひな形は頁の頭の「配るものの中」で行き来する。プランは左のメニューの独立した行・K-2030）。
//   入れ物（layout・運営の外枠）は K-946
export default function OpsSkillsPage() {
  redirect("/ops/skills/templates");
}
