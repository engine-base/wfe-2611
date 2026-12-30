"use client";
// 台帳の 1 件（K-2019）の「追加項目を足す・並べ替える」の小窓。行は台帳の項目・つまみで並べ替える・足す・×。
//   「決める」で K-2018 の updateLedgerDef に { version, stages: 今のまま, fields: 小窓の並び } を 1 回。
//   200 → 閉じて台帳の形と 1 件を読み直す／409 → 閉じて知らせて読み直す／ほか → 小窓の中に文
import { useRef, useState } from "react";
import { notify } from "@/components/k";
import { gripLive, useGripOrder } from "@/features/F9/settings/use-grip-order";
import { limitOf, typeText, type LedgerFieldA, type LedgerMetaA } from "@/features/V2/ledger-def/to-view";
import type { RecordDetailActs, RecordFieldsEdit } from "@/features/V2/record-detail/views";
import type { LedgerA } from "@/features/V2/records/answer";
import { call } from "@/lib/api/call";
import { downText, refusalText } from "../read";

const SCREEN = "record-detail";
const DONE = "項目の並びを決めました";

/** 小窓の中の 1 行（足した行は def が無い） */
interface Line {
  id: string;
  name: string;
  type: string;
  required: boolean;
  options: readonly string[] | null;
  role: string | null;
  /** 今ある項目の id（足した行には無い） */
  saved?: string;
}
const lineOf = (f: LedgerFieldA): Line => {
  const { id, name, type, required, options, role } = f;
  return { id, name, type, required, options, role, saved: id };
};

export interface FieldsEditApi {
  /** 小窓に渡す物（開いていなければ undefined） */
  edit: RecordFieldsEdit | undefined;
  acts: Pick<RecordDetailActs, "onFieldsOpen" | "onFieldsClose" | "onFieldsDone" | "onFieldAdd" | "onFieldRemove">;
}

export function useFieldsEdit(o: {
  ledger: LedgerA;
  /** 口の meta（足せる種類と上限） */
  meta: Pick<LedgerMetaA, "field_types" | "limits">;
  /** 決めた後・409 の後に、台帳の形と 1 件を読み直す */
  reload: () => Promise<void>;
}): FieldsEditApi {
  const { ledger, meta, reload } = o;
  const types = meta.field_types;
  const [lines, setLines] = useState<readonly Line[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | undefined>(undefined);
  const made = useRef(0);
  const locked = useRef(false);

  const grip = useGripOrder({
    ids: (lines ?? []).map((l) => l.id),
    canMove: (to, size) => to >= 0 && to < size,
    onDrop: (id, to) => {
      if (!lines) return;
      const moved = lines.find((l) => l.id === id);
      if (!moved) return;
      const rest = lines.filter((l) => l !== moved);
      setLines([...rest.slice(0, to), moved, ...rest.slice(to)]);
    },
    busy,
  });
  const close = (): void => {
    grip.onRelease();
    setLines(null);
    setError(undefined);
  };

  const save = async (): Promise<void> => {
    if (!lines || locked.current) return;
    locked.current = true;
    setBusy(true);
    setError(undefined);
    const body = {
      version: ledger.version,
      stages: ledger.stages.map((s) => ({ id: s.id, name: s.name, color_key: s.color_key, done: s.done })),
      fields: lines.map((l) => ({
        ...(l.saved ? { id: l.saved } : {}),
        name: l.name,
        type: l.type,
        required: l.required,
        options: l.options,
        role: l.role,
      })),
    };
    try {
      // 契約の型は段階と項目の中身を字の並びとしか書けない（口は物の並びを受ける）ので、体はここで型を外して渡す
      const r = await call("updateLedgerDef", { params: { id: ledger.id }, body: body as never, screenId: SCREEN });
      if (r.ok) {
        close();
        notify(DONE);
        await reload();
      } else if (r.status === 409) {
        close();
        notify(refusalText(r), { type: "error" });
        await reload();
      } else setError(refusalText(r));
    } catch {
      setError(downText()); // 網が切れた
    } finally {
      locked.current = false;
      setBusy(false);
    }
  };

  const shown = lines ? (grip.order ? grip.order.flatMap((id) => lines.filter((l) => l.id === id)) : lines) : null;
  return {
    edit: shown
      ? {
          defs: shown.map((l) => ({ id: l.id, name: l.name, type: typeText(l, types), required: l.required })),
          types: types.map((t) => t.label),
          optionTypes: types.filter((t) => t.has_options).map((t) => t.label),
          limits: {
            name: limitOf(meta, "name_chars"),
            options: limitOf(meta, "options"),
            optionChars: limitOf(meta, "option_chars"),
          },
          ledgerDefHref: "/settings/ledgers",
          busy,
          grip: gripLive(grip, busy),
          ...(error ? { error } : {}),
        }
      : undefined,
    acts: {
      onFieldsOpen: () => setLines(ledger.fields.map(lineOf)),
      onFieldsClose: close,
      onFieldsDone: () => void save(),
      onFieldAdd: (name, label, options) => {
        const type = types.find((t) => t.label === label);
        if (!lines || !type) return;
        made.current += 1;
        setLines([...lines, { id: `new-${made.current}`, name, type: type.key, required: false, options, role: null }]);
      },
      onFieldRemove: (id) => {
        if (lines) setLines(lines.filter((l) => l.id !== id));
      },
    },
  };
}
