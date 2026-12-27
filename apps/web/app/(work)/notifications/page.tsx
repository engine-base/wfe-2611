// 自分の設定 › お知らせ（K-843・K-2014・画面 account・行為 A74）。PC をつないでいなくても開く・どの役でも開ける。
//   中身は apps/web/features/V2/notices/screen.tsx（下絵 v2-notices の形・読みと送り方は features/F10/account/ の本体のフック）
import { NoticesScreen } from "@/features/V2/notices/screen";

export default function Notifications() {
  return <NoticesScreen />;
}
