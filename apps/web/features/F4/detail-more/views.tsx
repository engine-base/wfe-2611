"use client";
// 詳細の「…」のメニューの見た目（段 5・K-431・キャンバス TdMore）。押したときの関数を props で受けて描くだけ。
//   K-1458（D-128.205 ⑤）：「ほかのグループへ移す」「種別を変える」は属性の「グループ」「種別」の選ぶ欄へ移したので、ここから外した。
//   K-2064：「ひな形にする」「リンクをコピー」「実行の記録を見る」も動く。「ひな形にする」だけは、できないとき（空の本文・種別なし・管理者でない）に押せない形と訳を出す。
//   ⌘D・⌘L のキーの字は、動かないので出さない。
import { Menu, MenuItem, MenuPopup, MenuTrigger } from "@/components/k";
import { TEMPLATE_OFF } from "./template";
import "./more.css";

interface Item {
  key: string;
  label: string;
  sub?: string;
  /** 押す関数が無いときは押せない形にする（「ひな形にする」「消す」） */
  needsHandler?: boolean;
  danger?: boolean;
}

/** 項目の並び（キャンバスの順）。"—" は区切り線 */
const ITEMS: readonly (Item | "—")[] = [
  { key: "duplicate", label: "複製する" },
  { key: "template", label: "ひな形にする", sub: "この本文の形を次から使う", needsHandler: true },
  "—",
  { key: "link", label: "リンクをコピー" },
  { key: "versions", label: "版と差分を見る" },
  { key: "runs", label: "実行の記録を見る" },
  "—",
  { key: "delete", label: "消す", danger: true, needsHandler: true },
];

export interface MoreMenuProps {
  /** 最初から開いておく（モックで中身を見せる） */
  defaultOpen?: boolean;
  onDuplicate?: () => void;
  onVersions?: () => void;
  onLink?: () => void;
  onRuns?: () => void;
  /** 「ひな形にする」。無ければ押せない形で、訳（templateOff）を出す */
  onTemplate?: () => void;
  templateOff?: string;
  /** 「消す」（段 8 の K-590 が渡す・K-458 が口を足した）。無ければ押せない形のまま */
  onDelete?: () => void;
}

function Row({ item, handlers, off }: { item: Item; handlers: Record<string, (() => void) | undefined>; off: string }) {
  const onSelect = handlers[item.key];
  const body = (
    <span className="k-f4-more-main">
      <span className={item.danger ? "k-f4-more-danger" : undefined}>{item.label}</span>
      {item.sub ? <small>{item.sub}</small> : null}
    </span>
  );
  if (!item.needsHandler || onSelect) {
    return (
      <MenuItem className="k-f4-more-item" onSelect={onSelect}>
        {body}
      </MenuItem>
    );
  }
  return (
    <MenuItem className="k-f4-more-item" disabled>
      <span title={off}>{body}</span>
    </MenuItem>
  );
}

/** 詳細の頭の「…」と、開いた一覧 */
export function MoreMenu({
  defaultOpen = false,
  onDuplicate,
  onVersions,
  onLink,
  onRuns,
  onTemplate,
  templateOff = TEMPLATE_OFF.empty,
  onDelete,
}: MoreMenuProps) {
  const handlers = {
    duplicate: onDuplicate,
    template: onTemplate,
    link: onLink,
    versions: onVersions,
    runs: onRuns,
    delete: onDelete,
  };
  return (
    <Menu defaultOpen={defaultOpen}>
      <MenuTrigger label="ほかの操作" className="k-f4-more-btn">
        …
      </MenuTrigger>
      <MenuPopup align="end" className="k-f4-more-popup">
        {ITEMS.map((it, i) =>
          it === "—" ? (
            <div key={`sep-${i}`} role="separator" className="k-f4-more-sep" />
          ) : (
            <Row
              key={it.key}
              item={it}
              handlers={handlers}
              off={it.key === "template" ? templateOff : "まだ使えません"}
            />
          ),
        )}
      </MenuPopup>
    </Menu>
  );
}
