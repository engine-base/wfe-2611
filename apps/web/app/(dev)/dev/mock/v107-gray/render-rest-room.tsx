"use client";
// まだ押せない所の下見（K-2040）：AI との会話の「星をつけた会話」と「会話を探す」。本番の部品 TalkBody に見本の値を渡すだけ（口は呼ばない）。
//   当たりは見本の会話の題と中身の 1 行から作る（本番では探す口が返す）
import { useState } from "react";
import type { ConvFind, ConvStar } from "@/features/F5/room/conv-tools";
import { TalkBody, type ConvItem } from "@/features/F5/room/talk";
import type { Theme } from "@/lib/theme";
import { TALK_LIST } from "../f5/states/room-data";
import { ME, RoomPage } from "../f5/states/room-pages";

/** 会話と、その中身の 1 行 */
const TALKS: readonly (Required<ConvItem> & { said: string })[] = [
  {
    id: "c1",
    title: "来月の営業の段取りを考えたい",
    sub: "今日 09:40",
    group: "今日",
    said: "セイコー様の見積を先に出すのがよさそうです",
  },
  { id: "c4", title: "請求書の送り状の文面", sub: "今日 08:55", group: "今日", said: "敬語をそろえて短くしました" },
  {
    id: "c2",
    title: "保守更新 3 社の見積",
    sub: "11/01",
    group: "それ以前",
    said: "月額は据え置きで 3 社ぶん作りました",
  },
  { id: "c3", title: "応募文の書き出しを柔らかく", sub: "10/30", group: "それ以前", said: "書き出しを 3 つ出しました" },
  { id: "c5", title: "山田様への返信", sub: "10/28", group: "それ以前", said: "見積の金額の根拠を足しました" },
];
const CONVS: readonly ConvItem[] = TALKS.map(({ id, title, sub, group }) => ({ id, title, sub, group }));

function hitsOf(q: string): ReadonlyMap<string, string> | null {
  const word = q.trim();
  if (!word) return null;
  return new Map(
    TALKS.filter((t) => t.title.includes(word) || t.said.includes(word)).map(
      (t) => [t.id, t.said.includes(word) ? t.said : ""] as const,
    ),
  );
}

interface RoomProps {
  theme: Theme;
  /** 無ければ今の形（星も探すも押せない） */
  start?: { only: boolean; open: boolean; q: string };
}

function Room({ theme, start }: RoomProps) {
  const [ids, setIds] = useState<ReadonlySet<string>>(() => new Set(["c4", "c2"]));
  const [only, setOnly] = useState(start?.only ?? false);
  const [open, setOpen] = useState(start?.open ?? false);
  const [q, setQ] = useState(start?.q ?? "");
  const star: ConvStar = {
    ids,
    only,
    onOnly: setOnly,
    onStar: (id, on) => setIds((cur) => new Set(on ? [...cur, id] : [...cur].filter((x) => x !== id))),
  };
  const find: ConvFind = { open, onOpen: setOpen, q, onQ: setQ, hits: hitsOf(q) };
  return (
    <RoomPage theme={theme} ps="PS2" tab="talk">
      <TalkBody
        name={`${ME}のAI`}
        convs={CONVS}
        current="c1"
        entries={TALK_LIST}
        composer={{}}
        mview="list"
        {...(start ? { star, find } : {})}
      />
    </RoomPage>
  );
}

export const REST_ROOM_VIEWS = {
  "v107-rest-conv-now": ({ theme }: { theme: Theme }) => <Room theme={theme} />,
  "v107-rest-conv-star": ({ theme }: { theme: Theme }) => (
    <Room theme={theme} start={{ only: false, open: false, q: "" }} />
  ),
  "v107-rest-conv-star-only": ({ theme }: { theme: Theme }) => (
    <Room theme={theme} start={{ only: true, open: false, q: "" }} />
  ),
  "v107-rest-conv-find": ({ theme }: { theme: Theme }) => (
    <Room theme={theme} start={{ only: false, open: true, q: "見積" }} />
  ),
};
