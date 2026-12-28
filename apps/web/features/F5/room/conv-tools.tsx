"use client";
// 会話の一覧の「星をつけた会話」と「会話を探す」（K-2040 の下見・K-2057 で本番も同じ部品）。値を受け取って描くだけ（本番の値は use-conv-tools.tsx）。
//   星：会話の行の右の星を押すと付く・もう一度で外れる。上の「星をつけた会話」を押している間は、星の付いた会話だけを並べる。
//   探す：押すと欄が開く。当たった会話だけを並べ、題と、話した中身の当たった所を太く出す。欄を空にすると元の並びに戻る
import type { ReactNode } from "react";
import { Star } from "lucide-react";
import { Button, SearchField } from "@/components/k";
import { HitMark } from "@/features/F7/search/hit-mark";
import { FIND_MAX, hitTerms } from "./conv-hit";
import type { ConvItem } from "./talk";
import "@/features/F7/search/search.css";
import "./conv-tools.css";

export interface ConvStar {
  /** 星の付いた会話の id */
  ids: ReadonlySet<string>;
  /** 星の付いた会話だけを出しているか */
  only: boolean;
  onOnly: (only: boolean) => void;
  onStar: (id: string, on: boolean) => void;
}

export interface ConvFind {
  open: boolean;
  onOpen: (open: boolean) => void;
  q: string;
  onQ: (q: string) => void;
  /** 当たった会話の id → 当たった所の 1 行（題だけに当たった時は空の字）。言葉が空の間は null */
  hits: ReadonlyMap<string, string> | null;
}

/** 並べる会話：星だけ・当たった物だけに絞る（どちらも無ければそのまま） */
export function shownConvs(
  items: readonly ConvItem[],
  star: ConvStar | undefined,
  find: ConvFind | undefined,
): readonly ConvItem[] {
  const hits = find?.open ? find.hits : null;
  return items.filter((c) => (!star?.only || star.ids.has(c.id)) && (!hits || hits.has(c.id)));
}

export function StarOnlyButton({ star }: { star: ConvStar }) {
  return (
    <Button
      size="sm"
      variant="outlined"
      className="k-room-convs-tool"
      aria-pressed={star.only}
      onClick={() => star.onOnly(!star.only)}
    >
      星をつけた会話
    </Button>
  );
}

export function FindButton({ find }: { find: ConvFind }) {
  return (
    <Button
      size="sm"
      variant="outlined"
      className="k-room-convs-tool"
      aria-expanded={find.open}
      onClick={() => find.onOpen(!find.open)}
    >
      会話を探す
    </Button>
  );
}

export function FindBox({ find }: { find: ConvFind }) {
  return (
    <SearchField
      label="会話を探す"
      placeholder="題や、話した中身の言葉"
      value={find.q}
      maxLength={FIND_MAX}
      onChange={(e) => find.onQ(e.target.value)}
    />
  );
}

/** 会話の行の右に星を置く（star が無ければ行だけ） */
export function StarLine({
  conv,
  star,
  children,
}: {
  conv: ConvItem;
  star: ConvStar | undefined;
  children: ReactNode;
}) {
  if (!star) return <>{children}</>;
  const on = star.ids.has(conv.id);
  return (
    <div className="k-room-conv-line">
      {children}
      <button
        type="button"
        className="k-room-conv-star"
        aria-pressed={on}
        aria-label={`「${conv.title}」に星をつける`}
        onClick={() => star.onStar(conv.id, !on)}
      >
        <Star size={18} aria-hidden="true" />
      </button>
    </div>
  );
}

/** 会話の題。探している間は、当たった字に色を付ける */
export function ConvTitle({ title, find }: { title: string; find: ConvFind | undefined }) {
  return find?.open ? <HitMark text={title} terms={hitTerms(title, find.q)} /> : <>{title}</>;
}

/** 当たった所の 1 行（話した中身に当たった時だけ） */
export function HitLine({ conv, find }: { conv: ConvItem; find: ConvFind }) {
  const line = find.open ? find.hits?.get(conv.id) : undefined;
  if (!line) return null;
  return (
    <span className="k-room-conv-hit">
      <HitMark text={line} terms={hitTerms(line, find.q)} />
    </span>
  );
}

/** 絞って 0 件の時の 1 行 */
export function NoConv({ star, find }: { star: ConvStar | undefined; find: ConvFind | undefined }) {
  if (find?.open && find.hits) {
    return <p className="k-room-conv-none">「{find.q.trim()}」に当たる会話はありません</p>;
  }
  if (star?.only) {
    return <p className="k-room-conv-none">星をつけた会話はまだありません。会話の右の星を押すと、ここに集まります</p>;
  }
  return null;
}
