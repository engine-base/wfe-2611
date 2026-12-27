"use client";
// 運営：配るもの の、スキルにタグを当てはめる欄（K-2011・決める人 2026-12-27「どのスキルにどのタグを当てはめるかを、登録の時と編集の時に選べるようにする」）。
//   見た目だけ（値と口は props）。作る小窓・アップロードの小窓（size="field"）と、開いた中身の項目の行（size="row"）が同じ物を使う。
//   選ぶ欄は本体の KSelect（いくつでも選べる・選ぶ物の顔は色のタグ）。その場で新しいタグも足せる：下の欄に名前を書いて Enter（外へ出ても決まる）。
//   足したタグは灰で入り、そのまま付く（色と並びは「タグを管理する」で変える）。受けられない名前（空・長さ・同じ名前）は欄の下に誤り
import { Plus } from "lucide-react";
import { KSelect } from "@/components/k";
import { Inline, Stack } from "@/features/V2/parts";
import { EditText } from "./item-fields";
import { tagLook, type CatalogTag } from "./tags";

export interface TagPickProps {
  /** 選ぶ欄の name（半角） */
  name: string;
  /** field＝小窓の欄（項目名が上）／row＝項目の行の中（枠を出さない） */
  size: "field" | "row";
  /** タグのマスター（並びの順） */
  tags: readonly CatalogTag[];
  /** いま付いているタグの id */
  value: readonly string[];
  /** 新しいタグの名前の誤り */
  error?: string | undefined;
  /** 選び直した後の id の並び（マスターの並びの順） */
  onChange?: ((ids: string[]) => void) | undefined;
  /** その場で新しいタグを足す（名前を渡す。足せたら、呼び手がそのまま付ける） */
  onNew?: ((name: string) => void) | undefined;
}

export function TagPick(p: TagPickProps) {
  const row = p.size === "row";
  const body = (
    <>
      <KSelect
        multiple
        label="タグ"
        labelHidden={row}
        name={p.name}
        size={p.size}
        placeholder="タグを選ぶ"
        empty="まだタグがありません"
        options={p.tags.map((t) => ({ value: t.id, label: t.name, look: tagLook(t) }))}
        value={p.value}
        onChange={(v) => p.onChange?.(p.tags.map((t) => t.id).filter((id) => v.includes(id)))}
      />
      <Inline>
        <Plus size={14} aria-hidden="true" />
        {/* 足せたら（マスターの数が替わったら）欄を作り直して空にする。受けられなかった時は、書いた字を残す */}
        <EditText
          key={p.tags.length}
          label="新しいタグの名前"
          value=""
          placeholder="新しいタグ（書いて Enter）"
          onChange={p.onNew}
        />
      </Inline>
      {p.error ? <span className="k-err">{p.error}</span> : null}
    </>
  );
  return row ? <span className="k-v2oc-pair">{body}</span> : <Stack gap="sm">{body}</Stack>;
}
