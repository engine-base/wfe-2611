"use client";
// 台帳の形 /settings/ledgers（K-2018）の中身。題とタブは外の枠（app/(work)/(ledger)/layout.tsx・K-2035）が持つ：下絵 v2-ledger-def の部品 LedgerDefView に、口 listLedgerDefs の値と押した時の動きを渡す入れ物。
//   × と並べ替えは手元の並び（draft）だけを変える。「保存する」で今の並びを 1 回送る。「やめる」とグループ・タブの替えは、最後に読んだ形に戻す。
//   答えが替わったら（保存した・読み直した）、手元の並びは答えの形に戻る。
//   段階を足す・名前を変える・追加項目を足す（K-2064）は、小窓で入れた物を手元の並びに入れ、「保存する」で一緒に送る。台帳を足すは、小窓の「足す」で口を 1 回呼び、足した台帳を開く
import { useSearchParams } from "next/navigation";
import { useRef, useState } from "react";
import { CATALOG } from "@kaname/errors/catalog";
import { Button, ErrorState, LoadingBody, Row, notify } from "@/components/k";
import { gripLive, useGripOrder } from "@/features/F9/settings/use-grip-order";
import { colorOf } from "@/components/k/color-of";
import { FieldDialog, LedgerAddDialog, StageDialog, type LedgerAddValues } from "@/features/V2/ledger-def/dialogs";
import {
  adviceOf,
  limitOf,
  pickLedger,
  toSets,
  typeText,
  type LedgerDefA,
  type LedgerFieldA,
  type LedgerStageA,
} from "@/features/V2/ledger-def/to-view";
import { LedgerDefView, READ_ONLY } from "@/features/V2/ledger-def/views";
import type { LedgerBoard } from "@/features/F4/create-ticket/ledger-defs";
import { useGroupChoices } from "./use-groups";
import { STALE, useLedgerDefs, type LedgerDefsApi, type LedgerSent } from "./use-ledger-defs";

const SAVED = "台帳の形を保存しました";
const ASKED = "マネージャーに頼みました";
const ALL = "all";
const NO_ADD = "このグループに台帳を足す権限がありません。グループを選び直してください";
/** 上限の断りの正本の文 */
const fullText = (): string => CATALOG["E-LDG-003"]?.message ?? "";
/** 手元で足した行の id の頭（保存で送る時は id を付けない・口が振る） */
const NEW = "new-";
const idPart = (id: string): { id?: string } => (id.startsWith(NEW) ? {} : { id });

/** 開いている小窓（stage の name は、名前を変える段階。無ければ足す） */
type Open = { kind: "ledger" } | { kind: "stage"; name?: string } | { kind: "field" };

/** 手元の並び（どの答えの台帳から作ったかを持つ。答えが替わったら捨てる） */
interface Draft {
  of: LedgerDefA;
  stages: readonly LedgerStageA[];
  fields: readonly LedgerFieldA[];
}
const sameIds = (a: readonly { id: string }[], b: readonly { id: string }[]): boolean =>
  a.length === b.length && a.every((x, i) => x.id === b[i]?.id);

/** 段階の中身まで同じか（名前・色・終わりの段階を変えた時も「変えた」にする） */
const sameStages = (a: readonly LedgerStageA[], b: readonly LedgerStageA[]): boolean =>
  sameIds(a, b) && a.every((x, i) => x.name === b[i]?.name && x.color_key === b[i]?.color_key && x.done === b[i]?.done);

const fail = (r: LedgerSent): void => {
  if (r.ok) return;
  notify(r.status === 403 ? READ_ONLY : r.text, { type: "error" });
};

function Flow({ board, api, want }: { board: LedgerBoard; api: LedgerDefsApi; want: string | null }) {
  const [draft, setDraft] = useState<Draft | null>(null);
  const [dialog, setDialog] = useState<Open | null>(null);
  const [notice, setNotice] = useState<string | undefined>(undefined);
  const made = useRef(0);
  const groups = useGroupChoices(dialog?.kind === "ledger");
  const cur = pickLedger(board.defs, want);
  const now: Draft | null = cur
    ? draft && draft.of === cur
      ? draft
      : { of: cur, stages: cur.stages, fields: cur.fields }
    : null;
  const dirty = !!cur && !!now && !(sameStages(now.stages, cur.stages) && sameIds(now.fields, cur.fields));
  const readOnly = !!cur && !cur.can_edit;

  const grip = useGripOrder({
    ids: (now?.stages ?? []).map((s) => s.name),
    canMove: (to, size) => to >= 0 && to < size,
    onDrop: (name, to) => {
      if (!now) return;
      const moved = now.stages.find((s) => s.name === name);
      if (!moved) return;
      const rest = now.stages.filter((s) => s !== moved);
      setDraft({ ...now, stages: [...rest.slice(0, to), moved, ...rest.slice(to)] });
    },
    busy: api.busy,
  });

  const open = (id: string | undefined): void => {
    if (!id) return;
    grip.onRelease();
    setDraft(null); // 替える前に手元で変えた分は捨てる（最後に読んだ形に戻す）
    // 選んだ台帳は道の ?ledger が持つ（「台帳」のタブと左のメニューの印が同じ台帳になる）。頁は移らず、口も読まない
    window.history.replaceState(null, "", `/settings/ledgers?ledger=${encodeURIComponent(id)}`);
  };

  // つかんでいる間は、動かしている途中の並びで出す
  const shown = now
    ? grip.order
      ? grip.order.flatMap((n) => now.stages.filter((s) => s.name === n))
      : now.stages
    : [];
  const defs = board.defs.map((d) => (cur && d.id === cur.id ? { ...d, stages: shown } : d));
  const advice = cur ? adviceOf(board.meta.ai, cur) : undefined;

  const { meta } = board;
  const nameMax = limitOf(meta, "name_chars");
  const newId = (): string => {
    made.current += 1;
    return `${NEW}${made.current}`;
  };
  const show = (d: Open): void => {
    grip.onRelease();
    setNotice(undefined);
    setDialog(d);
  };
  const close = (): void => {
    setDialog(null);
    setNotice(undefined);
  };
  const addLedger = async (v: LedgerAddValues): Promise<void> => {
    setNotice(undefined);
    const r = await api.create({ name: v.name, scope_id: v.group });
    if (!r) return;
    if (!r.ok) return setNotice(r.status === 403 ? NO_ADD : r.text);
    close();
    open(r.id);
    notify(`台帳「${v.name}」を足しました`, { description: "段階と項目を決めて保存すると、台帳で使えます" });
  };
  const editing = dialog?.kind === "stage" ? now?.stages.find((s) => s.name === dialog.name) : undefined;

  const dialogs = (
    <>
      {dialog?.kind === "ledger" ? (
        <LedgerAddDialog
          groups={groups.groups}
          groupsState={groups.state}
          onGroupsRetry={groups.retry}
          group={cur?.group?.id ?? null}
          nameMax={nameMax}
          unsaved={dirty}
          busy={api.busy}
          notice={notice}
          onAdd={(v) => void addLedger(v)}
          onClose={close}
        />
      ) : null}
      {dialog?.kind === "stage" && now ? (
        <StageDialog
          {...(editing ? { init: { name: editing.name, color: colorOf(editing), done: editing.done } } : {})}
          taken={now.stages.filter((s) => s !== editing).map((s) => s.name)}
          nameMax={nameMax}
          onDone={(v) => {
            const next = { name: v.name, color_key: v.color, done: v.done };
            setDraft({
              ...now,
              stages: editing
                ? now.stages.map((s) => (s === editing ? { ...s, ...next } : s))
                : [...now.stages, { id: newId(), ...next, position: now.stages.length + 1 }],
            });
            close();
          }}
          onClose={close}
        />
      ) : null}
      {dialog?.kind === "field" && now ? (
        <FieldDialog
          types={meta.field_types}
          taken={now.fields.map((f) => f.name)}
          nameMax={nameMax}
          optionMax={limitOf(meta, "options")}
          optionChars={limitOf(meta, "option_chars")}
          onDone={(v) => {
            const added = { id: newId(), key: "", ...v, role: null, position: now.fields.length + 1 };
            setDraft({ ...now, fields: [...now.fields, added] });
            close();
          }}
          onClose={close}
        />
      ) : null}
    </>
  );

  return (
    <>
      <LedgerDefView
        sets={toSets(defs)}
        fields={(now?.fields ?? []).map((f) => ({
          id: f.id,
          name: f.name,
          type: typeText(f, board.meta.field_types),
          required: f.required,
        }))}
        {...(cur ? { group: cur.group?.id ?? ALL, current: cur.id } : {})}
        {...(advice ? { advice } : {})}
        {...(board.meta.ai?.stopped ? { aiStopped: true } : {})}
        {...(board.meta.can_manage ? {} : { forbidden: true })}
        onAskManager={() =>
          void api.ask().then((r) => {
            if (!r) return;
            if (r.ok) notify(ASKED);
            else fail(r);
          })
        }
        acts={{
          onGroup: (key) => open(board.defs.find((d) => (d.group?.id ?? ALL) === key)?.id),
          onLedger: open,
          groupOff: [],
          onStageRemove: (name) =>
            now ? setDraft({ ...now, stages: now.stages.filter((s) => s.name !== name) }) : undefined,
          onFieldRemove: (id) =>
            now ? setDraft({ ...now, fields: now.fields.filter((f) => f.id !== id) }) : undefined,
          onLedgerAdd: () =>
            board.defs.length >= limitOf(meta, "ledgers")
              ? void notify(fullText(), { type: "error" })
              : show({ kind: "ledger" }),
          onStageAdd: () =>
            now && now.stages.length >= limitOf(meta, "stages")
              ? void notify(fullText(), { type: "error" })
              : show({ kind: "stage" }),
          onStageEdit: (name) => show({ kind: "stage", name }),
          onFieldAdd: () =>
            now && now.fields.length >= limitOf(meta, "fields")
              ? void notify(fullText(), { type: "error" })
              : show({ kind: "field" }),
          onSave: () => {
            if (!cur || !now || !dirty || readOnly) return;
            const body = {
              version: cur.version,
              stages: now.stages.map((s) => ({ ...idPart(s.id), name: s.name, color_key: s.color_key, done: s.done })),
              fields: now.fields.map((f) => ({
                ...idPart(f.id),
                name: f.name,
                type: f.type,
                required: f.required,
                options: f.options,
                role: f.role,
              })),
            };
            void api.save(cur.id, body).then((r) => {
              if (!r) return;
              if (r.ok) return notify(SAVED);
              fail(r);
              if (r.code === STALE) setDraft(null); // 読み直した形に戻す
            });
          },
          onCancel: () => {
            grip.onRelease();
            setDraft(null);
          },
          onStageMove: gripLive(grip, api.busy),
          busy: api.busy,
          dirty,
          asking: api.asking,
          ...(readOnly ? { readOnly: true } : {}),
        }}
      />
      {dialogs}
    </>
  );
}

export function LedgerDefScreen() {
  const api = useLedgerDefs();
  const want = useSearchParams().get("ledger");
  if (api.loading || !api.read) return <LoadingBody shape="list" />;
  if (api.read.kind === "failed")
    return (
      <>
        <ErrorState code={api.read.code} />
        <Row>
          <Button variant="outlined" onClick={() => void api.reload()}>
            もう一度読み込む
          </Button>
        </Row>
      </>
    );
  return <Flow board={api.read.data} api={api} want={want} />;
}
