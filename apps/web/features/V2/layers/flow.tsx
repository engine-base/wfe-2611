"use client";
// グループ（メンバーの中）の下絵の入れ物（K-2008）：グループの並び・開け閉め・開いている小窓を持ち、押したら実際に開く・足される・並びが替わる。
//   ［＋ グループ］→ 足す小窓 →「足す」でメンバーの画面にグループが増える（名前が空・短い名前が重なると欄の下に誤り）。
//   見出しの「直す」→ 直す小窓 →「保存する」で名前・マネージャー・色が変わる。［並びを替える］→ 上へ・下へ →「保存する」で並びが替わる。
//   足す小窓の 層 ▾「層の名前と並びを直す」→ 層の小窓 →「保存する」・「やめる」で足す小窓へ戻る。
//   状態の入口（?state=…）は、最初の値 init を変えた物。views と本番の部品（features/F10/members）は描くだけ
import { useState } from "react";
import { notify } from "@/components/k";
import type { GroupFormErrors, GroupFormValues, GroupPerson } from "@/features/F10/members/group-dialogs";
import { groupKey, type GroupData } from "@/features/F10/members/views";
import { LayersView, type LayersDialogState, type LayersViewProps } from "./views";

type AddState = Extract<LayersDialogState, { kind: "add" }>;

/** 上へ・下へ：i 番目を by だけ動かした並び */
function moved<T>(rows: readonly T[], i: number, by: -1 | 1): readonly T[] {
  const j = i + by;
  const a = rows[i];
  const b = rows[j];
  if (a === undefined || b === undefined) return rows;
  return rows.map((r, k) => (k === i ? b : k === j ? a : r));
}

/** 足す小窓の誤り（名前が空・短い名前が空か、もう使われている・新しい層の名前が空） */
function errorsOf(d: AddState, groups: readonly GroupData[]): GroupFormErrors {
  const code = d.values.code.normalize("NFKC").trim().toUpperCase();
  return {
    ...(d.values.name.trim() ? {} : { name: "名前を入れてください" }),
    ...(code === ""
      ? { code: "短い名前を入れてください" }
      : groups.some((g) => g.code === code)
        ? { code: "この短い名前は、もう使われています" }
        : {}),
    ...(d.newLayer !== undefined && d.newLayer.trim() === "" ? { newLayer: "層の名前を入れてください" } : {}),
  };
}

export function LayersFlow({ init, layers }: { init: LayersViewProps; layers: readonly string[] }) {
  const [groups, setGroups] = useState<readonly GroupData[]>(init.groups);
  const [open, setOpen] = useState<readonly string[]>(init.open);
  const [dialog, setDialog] = useState<LayersDialogState | undefined>(init.dialog);
  const [layerNames, setLayerNames] = useState<readonly string[]>(layers);
  /** 層の小窓を開く前の、足す小窓の中身（層の小窓を閉じたら戻す） */
  const [kept, setKept] = useState<AddState | undefined>(undefined);

  // マネージャーとメンバーの候補：いまのグループに居る人（兼ねる人も 1 度だけ・人の鍵は名前）
  const names = [...new Set(groups.flatMap((g) => g.rows.map((r) => r.name)))];
  const people: readonly GroupPerson[] = names.map((name) => ({ id: name, name }));
  const picked = dialog?.kind === "add" ? dialog.values : undefined;
  const candidates = picked
    ? people.filter((p) => p.name.includes(picked.query.trim()) && !picked.members.includes(p.id))
    : [];
  const blank: GroupFormValues = {
    name: "",
    code: "",
    layer: layerNames[0] ?? "",
    manager: "",
    members: [],
    query: "",
    tone: "teal",
  };

  const submit = (): void => {
    if (!dialog) return;
    if (dialog.kind === "add") {
      const errors = errorsOf(dialog, groups);
      if (Object.keys(errors).length > 0) {
        setDialog({ ...dialog, errors });
        return;
      }
      const v = dialog.values;
      const code = v.code.normalize("NFKC").trim().toUpperCase();
      const rows = groups.flatMap((g) => g.rows);
      const added: GroupData = {
        code,
        name: v.name.trim(),
        tone: v.tone,
        manager: v.manager,
        rows: v.members.flatMap((m) => rows.find((r) => r.name === m) ?? []),
      };
      setGroups([...groups, added]);
      setOpen([...open, groupKey(added)]);
      if (dialog.newLayer !== undefined) setLayerNames([...layerNames, dialog.newLayer.trim()]);
      setDialog(undefined);
      notify(`グループ「${added.name}」を足しました`);
    } else if (dialog.kind === "edit") {
      const v = dialog.values;
      setGroups(
        groups.map((g) =>
          groupKey(g) === dialog.key ? { ...g, name: v.name.trim() || g.name, tone: v.tone, manager: v.manager } : g,
        ),
      );
      setDialog(undefined);
      notify("グループを直しました");
    } else if (dialog.kind === "order") {
      setGroups(dialog.rows.flatMap((r) => groups.find((g) => g.code === r.code) ?? []));
      setDialog(undefined);
      notify("グループの並びを替えました");
    } else {
      setLayerNames(dialog.rows.map((r) => r.name));
      setDialog(kept ? { ...kept, values: { ...kept.values, layer: dialog.rows[0]?.name ?? "" } } : undefined);
      setKept(undefined);
      notify("層の名前と並びを直しました");
    }
  };

  return (
    <LayersView
      groups={groups}
      open={open}
      {...(dialog ? { dialog } : {})}
      acts={{
        layers: layerNames,
        people,
        candidates,
        onToggle: (key) => setOpen(open.includes(key) ? open.filter((k) => k !== key) : [...open, key]),
        onAddGroup: () => setDialog({ kind: "add", values: blank }),
        onEditGroup: (key) => {
          const g = groups.find((x) => groupKey(x) === key);
          if (!g) return;
          setDialog({
            kind: "edit",
            key,
            memberCount: g.rows.length,
            values: { ...blank, name: g.name, code: g.code, layer: g.name, manager: g.manager, tone: g.tone },
          });
        },
        onReorder: () =>
          setDialog({
            kind: "order",
            rows: groups.map((g) => ({ code: g.code, name: g.name, tone: g.tone, count: g.rows.length })),
          }),
        onValues: (patch) => {
          if (dialog?.kind !== "add" && dialog?.kind !== "edit") return;
          // 欄を直したら、その小窓の誤りは消す（もう一度「足す」で確かめ直す）
          const values = { ...dialog.values, ...patch };
          if (dialog.kind === "edit") setDialog({ ...dialog, values });
          else
            setDialog({ kind: "add", values, ...(dialog.newLayer !== undefined ? { newLayer: dialog.newLayer } : {}) });
        },
        onNewLayer: (label) => {
          if (dialog?.kind === "add") setDialog({ ...dialog, newLayer: label });
        },
        onEditLayers: () => {
          if (dialog?.kind !== "add") return;
          setKept(dialog);
          setDialog({ kind: "layers", rows: layerNames.map((name) => ({ name, groups: 1 })) });
        },
        onSubmit: submit,
        onCancel: () => {
          // 層の小窓を足す小窓から開いた時は、足す小窓へ戻る
          setDialog(dialog?.kind === "layers" ? kept : undefined);
          setKept(undefined);
        },
        onMove: (i, by) => {
          if (dialog?.kind === "order") setDialog({ ...dialog, rows: moved(dialog.rows, i, by) });
          else if (dialog?.kind === "layers") setDialog({ ...dialog, rows: moved(dialog.rows, i, by) });
        },
        onLayerName: (i, v) => {
          if (dialog?.kind !== "layers") return;
          setDialog({
            ...dialog,
            rows: dialog.rows.map((r, k) => (k === i ? { ...r, name: v, label: r.label ?? r.name } : r)),
          });
        },
        onAddLayer: () => {
          const base: AddState = kept ?? { kind: "add", values: blank };
          setDialog({ ...base, newLayer: "" });
          setKept(undefined);
        },
      }}
    />
  );
}
