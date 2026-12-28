"use client";
// 会社モデル › 台帳の形 /settings/ledgers（K-2018）：下絵 v2-ledger-def の部品 LedgerDefView に、口 listLedgerDefs の値と押した時の動きを渡す入れ物。
//   × と並べ替えは手元の並び（draft）だけを変える。「保存する」で今の並びを 1 回送る。「やめる」とグループ・タブの替えは、最後に読んだ形に戻す。
//   答えが替わったら（保存した・読み直した）、手元の並びは答えの形に戻る。台帳を足す・段階を足す・追加項目を足す・名前を変える は下絵のまま準備中の形
import { useSearchParams } from "next/navigation";
import { useState, type ReactNode } from "react";
import { Button, ErrorState, LoadingBody, Row, notify } from "@/components/k";
import "@/components/k/me-sub.css";
import { gripLive, useGripOrder } from "@/features/F9/settings/use-grip-order";
import { ShellFrame } from "@/features/F4/create-ticket/shell-host";
import {
  adviceOf,
  pickLedger,
  toSets,
  typeText,
  type LedgerDefA,
  type LedgerFieldA,
  type LedgerStageA,
} from "@/features/V2/ledger-def/to-view";
import { LedgerDefView, READ_ONLY } from "@/features/V2/ledger-def/views";
import { STALE, useLedgerDefs, type LedgerBoard, type LedgerDefsApi, type LedgerSent } from "./use-ledger-defs";

const LABEL = "台帳の形";
const TITLE_ID = "ledger-def-title";
const SAVED = "台帳の形を保存しました";
const ASKED = "マネージャーに頼みました";
const ALL = "all";

/** 題だけの外枠（読み中・読めなかった時） */
function Frame({ children }: { children: ReactNode }) {
  return (
    <section className="k-root k-page k-me-page" aria-labelledby={TITLE_ID}>
      <header className="k-page-head">
        <h1 id={TITLE_ID}>{LABEL}</h1>
      </header>
      {children}
    </section>
  );
}

/** 手元の並び（どの答えの台帳から作ったかを持つ。答えが替わったら捨てる） */
interface Draft {
  of: LedgerDefA;
  stages: readonly LedgerStageA[];
  fields: readonly LedgerFieldA[];
}
const sameIds = (a: readonly { id: string }[], b: readonly { id: string }[]): boolean =>
  a.length === b.length && a.every((x, i) => x.id === b[i]?.id);

const fail = (r: LedgerSent): void => {
  if (r.ok) return;
  notify(r.status === 403 ? READ_ONLY : r.text, { type: "error" });
};

function Flow({ board, api, first }: { board: LedgerBoard; api: LedgerDefsApi; first: string | null }) {
  const [picked, setPicked] = useState<string | null>(first);
  const [draft, setDraft] = useState<Draft | null>(null);
  const cur = pickLedger(board.defs, picked);
  const now: Draft | null = cur
    ? draft && draft.of === cur
      ? draft
      : { of: cur, stages: cur.stages, fields: cur.fields }
    : null;
  const dirty = !!cur && !!now && !(sameIds(now.stages, cur.stages) && sameIds(now.fields, cur.fields));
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
    setPicked(id);
  };

  // つかんでいる間は、動かしている途中の並びで出す
  const shown = now
    ? grip.order
      ? grip.order.flatMap((n) => now.stages.filter((s) => s.name === n))
      : now.stages
    : [];
  const defs = board.defs.map((d) => (cur && d.id === cur.id ? { ...d, stages: shown } : d));
  const advice = cur ? adviceOf(board.meta.ai, cur) : undefined;

  return (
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
        onFieldRemove: (id) => (now ? setDraft({ ...now, fields: now.fields.filter((f) => f.id !== id) }) : undefined),
        onSave: () => {
          if (!cur || !now || !dirty || readOnly) return;
          const body = {
            version: cur.version,
            stages: now.stages.map((s) => ({ id: s.id, name: s.name, color_key: s.color_key, done: s.done })),
            fields: now.fields.map((f) => ({
              id: f.id,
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
  );
}

function Body() {
  const api = useLedgerDefs();
  const first = useSearchParams().get("ledger");
  if (api.loading || !api.read)
    return (
      <Frame>
        <LoadingBody shape="list" />
      </Frame>
    );
  if (api.read.kind === "failed")
    return (
      <Frame>
        <ErrorState code={api.read.code} />
        <Row>
          <Button variant="outlined" onClick={() => void api.reload()}>
            もう一度読み込む
          </Button>
        </Row>
      </Frame>
    );
  return <Flow board={api.read.data} api={api} first={first} />;
}

export function LedgerDefScreen() {
  return (
    <ShellFrame screen="ledger-def" crumbs={[{ label: "会社モデル", href: "/company-model" }, { label: LABEL }]}>
      <Body />
    </ShellFrame>
  );
}
