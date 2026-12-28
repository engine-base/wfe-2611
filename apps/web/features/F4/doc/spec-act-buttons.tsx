// 確認項目の欄の終わりの 2 つのボタンの見本（下絵だけが使う・押しても何も起きない。本番は features/F4/specs/specs-item.tsx の Acts・K-1969）
import { Button } from "@/components/k";

export function SpecActButtons() {
  return (
    <>
      <Button variant="outlined" size="sm">
        ＋ 確認項目を足す
      </Button>
      <Button variant="outlined" size="sm">
        AI の案を出す
      </Button>
    </>
  );
}
