"use client";
// 会話（スレッド）の下絵の入れ物（K-2006）：開いている会話・書く欄の字・送った吹き出しを持つ。views と本番の部品（features/F5/room）は描くだけ。
//   一覧の行を押すと右の中身がその会話・スレッドに替わる（狭い幅は中身だけになり、「‹」で一覧へ戻る）。「新しい会話」で空の会話が開く。
//   書く欄に字を入れて送ると、自分の吹き出しが下に増える（新しい会話で送ると、一覧の一番上に行が増える）。AI が止まっている時は送れない。
//   中身の見本が無い行（EG-140・EG-131・提案書の言い回し）は、始まりの 1 行だけで開く。
//   状態の入口（?state=…）は、最初の値 init を変えた物
import { useState } from "react";
import type { CloneThreadViewProps, ConvRow, ThreadLine } from "./views";
import { CloneThreadView } from "./views";

type Room = Pick<CloneThreadViewProps, "lines" | "placeholder" | "notice">;

/** 中身の見本が無い行の始まり：スレッドは「どのチケットから始まったか」の 1 行・ふつうの会話は日付の 1 行 */
function opening(row: ConvRow | undefined): readonly ThreadLine[] {
  if (!row) return [];
  return row.thread
    ? [{ kind: "sys", text: `チケット ${row.thread.number}「${row.title}」から始まったスレッド` }]
    : [{ kind: "day", label: row.when }];
}

export function CloneThreadFlow({
  init,
  rooms,
}: {
  init: CloneThreadViewProps;
  /** 行を押した時に開く会話の中身（開いている会話の id が同じ物を使う） */
  rooms: readonly CloneThreadViewProps[];
}) {
  const [convs, setConvs] = useState<readonly ConvRow[]>(init.convs);
  const [current, setCurrent] = useState<string | null>(init.current);
  const [mview, setMview] = useState(init.mview);
  const [text, setText] = useState("");
  /** 会話ごとの、この下絵の中で送った吹き出し */
  const [sent, setSent] = useState<Readonly<Record<string, readonly ThreadLine[]>>>({});
  const [made, setMade] = useState(0);

  const found = current === init.current ? init : rooms.find((r) => r.current === current && r.name === init.name);
  const room: Room = found ?? { lines: opening(convs.find((c) => c.id === current)) };
  // AI が止まっている帯は、どの会話を開いても出す（会話ごとの帯より先）
  const notice = init.off ? init.notice : room.notice;

  const send = (): void => {
    const body = text.trim();
    if (!body) return;
    const id = current ?? `new-${made}`;
    const line: ThreadLine = {
      kind: "msg",
      id: `sent-${id}-${(sent[id] ?? []).length}`,
      side: "me",
      time: "今",
      text: body,
    };
    if (current === null) {
      setConvs([{ id, title: body.slice(0, 20), when: "今", group: "今日" }, ...convs]);
      setCurrent(id);
      setMade(made + 1);
    }
    setSent({ ...sent, [id]: [...(sent[id] ?? []), line] });
    setText("");
  };

  return (
    <CloneThreadView
      {...init}
      convs={convs}
      current={current}
      lines={current === null ? [] : [...room.lines, ...(sent[current] ?? [])]}
      mview={mview}
      placeholder={room.placeholder}
      notice={notice}
      acts={{
        onPick: (id) => {
          setCurrent(id);
          setMview("chat");
          setText("");
        },
        onNew: () => {
          setCurrent(null);
          setMview("chat");
          setText("");
        },
        onBack: () => setMview("list"),
        text,
        onText: setText,
        onSend: send,
      }}
    />
  );
}
