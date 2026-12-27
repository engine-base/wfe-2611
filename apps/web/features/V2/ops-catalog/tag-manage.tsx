"use client";
// 運営：配るもの の「タグを管理する」の小窓（K-2011）。見た目だけ（値と口は props・口は呼ばない）。
//   並びと形は本体のチケットの設定（優先度のマスタ features/F9/settings/priority-panel.tsx）と同じ：左のつまみで並べ替え・色のタグ・使っている数・直す・消す。
//   部品も本体の物：色のタグ ColorFace・色の選び ColorPick・行の外枠 EditRowForm・「〜を足す」AddRowButton・つまみ gripProps／dropProps・消す確かめ Confirm。
//   「タグを足す」は一覧の上に 1 つだけ（足した行は一覧の末に入る）。名前の誤り（空・長さ・同じ名前）は欄の下。消す時は、付いているスキルの数を出して確かめる
import { GripVertical } from "lucide-react";
import { Button, ColorFace, ColorPick, Confirm, Dialog, TextField } from "@/components/k";
import { AddRowButton, EditRowForm } from "@/features/F9/settings/row-parts";
import "@/features/F9/settings/settings.css";
import { dropProps, gripProps, type GripLive } from "@/features/F9/settings/use-grip-order";
import { TAG_NEW, tagLock, tagLook, type CatalogTag, type TagDraft, type TagManage } from "./tags";

export interface TagManageProps {
  /** タグのマスター（並びの順） */
  tags: readonly CatalogTag[];
  /** 「タグを管理する」の小窓（開いている間だけ中身を持つ） */
  tagManage?: TagManage | null;
  /** つまみでつかんでいる間の並び（タグの id。つかんでいなければ持たない） */
  tagOrder?: readonly string[] | null;
  tagGrip?: GripLive | undefined;
  /** 小窓を開く・閉じる */
  onTagManage?: (open: boolean) => void;
  /** 直す行を開く（id）・足す行を開く（TAG_NEW）・やめる（null） */
  onTagEdit?: (id: string | null) => void;
  onTagDraft?: (part: Partial<TagDraft>) => void;
  onTagSave?: () => void;
  /** 消す確かめを開く（id）・やめる（null） */
  onTagDeleteAsk?: (id: string | null) => void;
  onTagDeleteConfirm?: () => void;
}

interface Inner {
  p: TagManageProps;
  m: TagManage;
}

/** 名前と色の欄（直す行と足す行で同じ） */
function Fields({ p, m, label }: Inner & { label: string }) {
  return (
    <EditRowForm label={label} canSave onSave={() => p.onTagSave?.()}>
      <TextField
        label="名前"
        name="tag_name"
        required
        value={m.draft.name}
        error={m.error}
        onChange={(e) => p.onTagDraft?.({ name: e.target.value })}
      />
      <ColorPick
        value={m.draft.color}
        name="tag_color"
        lookOf={(color) => tagLook({ name: m.draft.name, color })}
        onChange={(color) => p.onTagDraft?.({ color })}
      />
      <div className="k-f9s-acts">
        <Button variant="outlined" onClick={() => p.onTagEdit?.(null)}>
          やめる
        </Button>
        <Button type="submit">保存する</Button>
      </div>
    </EditRowForm>
  );
}

function Row({ p, m, t, used }: Inner & { t: CatalogTag; used: number }) {
  const locked = tagLock(t);
  const editing = m.editing === t.id;
  return (
    <li className="k-f9s-stage" data-editing={editing || undefined} {...dropProps(t.id, p.tagGrip)}>
      <div className="k-f9s-stage-row">
        <button
          type="button"
          className="k-f9s-grip"
          aria-label={`${t.name}を並べ替える`}
          {...gripProps({ id: t.id }, p.tagGrip)}
        >
          <GripVertical size={16} aria-hidden="true" />
        </button>
        <ColorFace look={tagLook(t)} />
        <span className="k-f9s-lock">{`${used} 個のスキルに付いている`}</span>
        <span className="k-f9s-stage-acts">
          {editing ? null : (
            <Button variant="outlined" size="sm" aria-label={`${t.name}を直す`} onClick={() => p.onTagEdit?.(t.id)}>
              直す
            </Button>
          )}
          <Button
            variant="ghost"
            size="sm"
            aria-label={`${t.name}を消す`}
            {...(locked
              ? { "aria-disabled": true, tabIndex: -1, title: locked }
              : { onClick: () => p.onTagDeleteAsk?.(t.id) })}
          >
            消す
          </Button>
        </span>
      </div>
      {editing ? <Fields p={p} m={m} label={`タグ「${t.name}」を直す`} /> : null}
    </li>
  );
}

/** 消す確かめ：付いているスキルの数を出す */
function DeleteConfirm({ p, m, useOf }: Inner & { useOf: (id: string) => number }) {
  const target = p.tags.find((t) => t.id === m.deleting);
  if (!target) return null;
  const used = useOf(target.id);
  return (
    <Confirm
      open
      title={`タグ「${target.name}」を消す`}
      description={
        used > 0
          ? `「${target.name}」は ${used} 個のスキルに付いています。消すと、そのスキルからこのタグが外れます（スキルは消えません）。`
          : `「${target.name}」は、どのスキルにも付いていません。`
      }
      caution={["消したタグは元に戻せません。"]}
      confirmLabel={used > 0 ? `${used} 個のスキルから外して消す` : "消す"}
      onOpenChange={(o) => {
        if (!o) p.onTagDeleteAsk?.(null);
      }}
      onConfirm={() => p.onTagDeleteConfirm?.()}
    />
  );
}

/** useOf＝そのタグが付いているスキルの数 */
export function TagManageDialog({ p, useOf }: { p: TagManageProps; useOf: (id: string) => number }) {
  const m = p.tagManage;
  if (!m) return null;
  const rows = p.tagOrder ? p.tagOrder.flatMap((id) => p.tags.filter((t) => t.id === id)) : p.tags;
  return (
    <>
      <Dialog
        open
        size="connect"
        title="タグを管理する"
        subtitle="スキルに付けるタグです。上から順に、タグを選ぶ所と一覧の札に並びます。左のつまみで並べ替えます。"
        onOpenChange={(o) => {
          if (!o) p.onTagManage?.(false);
        }}
        actions={
          <Button variant="outlined" onClick={() => p.onTagManage?.(false)}>
            閉じる
          </Button>
        }
      >
        <div className="k-f9s-stack">
          {/* 「タグを足す」は一覧の上（決める人 2026-12-27「どうやって新規作成がないの？」：タグが何個に増えても、小窓を送らずに見える所）。足す欄もここに開く。一覧の下には置かない（入口は 1 つ） */}
          {m.editing === TAG_NEW ? (
            <div className="k-f9s-stage" data-editing>
              <Fields p={p} m={m} label="タグを足す" />
            </div>
          ) : (
            <AddRowButton label="タグを足す" full={false} fullTitle="" onAdd={() => p.onTagEdit?.(TAG_NEW)} />
          )}
          <ol className="k-f9s-stages" aria-label="タグ">
            {rows.map((t) => (
              <Row key={t.id} p={p} m={m} t={t} used={useOf(t.id)} />
            ))}
          </ol>
        </div>
      </Dialog>
      <DeleteConfirm p={p} m={m} useOf={useOf} />
    </>
  );
}
