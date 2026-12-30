"use client";
// 運営：開示資料（/ops/disclosure・K-2026）の入れ物。getOpsDisclosure を 1 回読み → 下絵と同じ部品 OpsDisclosureView に表の値と押したときの関数を渡す。
//   「新しい版を出す」「この版に戻す」は確かめの小窓を挟む（全社に出て取り消せない）。「サブプロセッサを足す」は小窓で入れる。
//   「雛形を置く」「雛形を差し替える」の動きは dpa-placer.tsx（K-2063）。「PDF を開く」は押すたびに期限つきの URL を求めて新しい窓で開く。
//   書く口は送っている間 2 回目を送らない。うまくいった答えの data で一覧を置き換える（読み直さない）。断りの出し方は 11_tickets/K-2026.md の表
import { useQueryClient } from "@tanstack/react-query";
import { CATALOG } from "@kaname/errors/catalog";
import { useRef, useState } from "react";
import { notify } from "@/components/k";
import { PlansFallback, useRelogin } from "@/features/F12/ops2/plans-screen";
import { PublishConfirm, SubprocessorDialog } from "@/features/V2/ops-disclosure/dialogs";
import {
  EMPTY_SUB_FORM,
  draftOf,
  isDisclosure,
  minEffective,
  signedUrlOf,
  subBody,
  subFormBlank,
  toViewProps,
  versionLabel,
  type DisclosureVersion,
  type OpsDisclosure,
  type SubprocessorForm,
} from "@/features/V2/ops-disclosure/disclosure-shape";
import { OpsDisclosureView, READONLY_TITLE } from "@/features/V2/ops-disclosure/views";
import { DpaPlacer } from "./dpa-placer";
import {
  DISCLOSURE_KEY,
  addSubprocessor,
  publishVersion,
  readDpaFile,
  revertVersion,
  useDisclosure,
} from "./use-ops-disclosure";

const TITLE = "開示資料";
const FAILED = {
  publish: "出せませんでした。何も変わっていません。もう一度押してください",
  revert: "戻せませんでした。何も変わっていません。もう一度押してください",
  sub: "足せませんでした。何も変わっていません。もう一度押してください",
} as const;
const MISSING = "この版は見つかりません";
/** 足す口が字や日を断った（押し直しても通らないので、直す所を言う） */
const SUB_INVALID = "入れた内容を受け付けられませんでした。字の長さと、有効になる日を直してください";
const PDF_FAILED = "PDF を開けませんでした。もう一度押してください";
const PDF_MISSING = "DPA の雛形が見つかりません";
type Kind = keyof typeof FAILED;
type Answer = Awaited<ReturnType<typeof publishVersion>>;

type Open =
  | { kind: "publish"; draft: DisclosureVersion }
  | { kind: "revert"; target: DisclosureVersion }
  | { kind: "sub" }
  | { kind: "dpa" }
  | null;

/** 断りに付いた名前（detail.names）。字の並びでなければ空 */
const namesOf = (body: unknown): string[] => {
  const detail = typeof body === "object" && body !== null ? (body as Record<string, unknown>)["detail"] : undefined;
  const names =
    typeof detail === "object" && detail !== null ? (detail as Record<string, unknown>)["names"] : undefined;
  return Array.isArray(names) ? names.filter((n): n is string => typeof n === "string") : [];
};

/** 読み込み中・読めなかった時に views へ渡す空の値 */
const EMPTY_VIEW = { versions: [], hasDiff: false, dpa: null, subprocessors: [], noticeDays: 0 } as const;

export function OpsDisclosureScreen() {
  const q = useDisclosure();
  useRelogin(q.data?.kind === "login");
  if (q.data?.kind === "login") return null;
  if (q.data?.kind === "forbidden")
    return <PlansFallback title={TITLE} kind="forbidden" retry={() => void q.refetch()} />;
  if (q.isPending) return <OpsDisclosureView {...EMPTY_VIEW} load="loading" />;
  if (q.data?.kind !== "ok") return <OpsDisclosureView {...EMPTY_VIEW} load="error" onRetry={() => void q.refetch()} />;
  return <OpsDisclosureEditor data={q.data.data} />;
}

function OpsDisclosureEditor({ data }: { data: OpsDisclosure }) {
  const qc = useQueryClient();
  const [relogin, setRelogin] = useState(false);
  useRelogin(relogin);
  const [open, setOpen] = useState<Open>(null);
  const [form, setForm] = useState<SubprocessorForm>(EMPTY_SUB_FORM);
  const [error, setError] = useState<{ text: string; names: string[] } | null>(null);
  const [busy, setBusy] = useState(false);
  const sending = useRef(false);
  const opening = useRef(false);

  const reread = () => qc.invalidateQueries({ queryKey: DISCLOSURE_KEY });
  const close = () => {
    setOpen(null);
    setError(null);
  };
  /** 小窓を閉じ、知らせを出して読み直す */
  const closeWith = async (text: string) => {
    close();
    notify(text);
    await reread();
  };
  const textOf = (code: string | undefined, kind: Kind): string => (code && CATALOG[code]?.message) || FAILED[kind];

  /** 断りの出し方（チケットの表）。小窓に残す文は setError、閉じる物は知らせ */
  const refused = async (r: Exclude<Answer, { ok: true }>, kind: Kind): Promise<void> => {
    if (r.status === 401) return setRelogin(true);
    if (r.status === 403) return closeWith(READONLY_TITLE);
    if (r.status === 404 && kind === "revert") return closeWith(MISSING);
    if (r.status === 409 && r.code === "E-DISC-006")
      return setError({ text: textOf(r.code, kind), names: kind === "publish" ? namesOf(r.body) : [] });
    if (r.status === 409 && kind === "sub" && r.code === "E-DISC-007")
      return setError({ text: textOf(r.code, kind), names: [] });
    if (r.status === 409 && kind !== "sub" && r.code && ["E-DISC-003", "E-DISC-004", "E-DISC-005"].includes(r.code))
      return closeWith(textOf(r.code, kind));
    if (r.status === 422 && kind === "sub") return setError({ text: SUB_INVALID, names: [] });
    setError({ text: FAILED[kind], names: [] });
  };

  /** 書く口を 1 回だけ呼ぶ。うまくいったら答えで一覧を置き換える */
  const send = async (kind: Kind, job: () => Promise<Answer>, done: (next: OpsDisclosure) => void) => {
    if (sending.current || !data.can_edit) return;
    sending.current = true;
    setBusy(true);
    setError(null);
    try {
      let r: Answer;
      try {
        r = await job();
      } catch {
        setError({ text: FAILED[kind], names: [] }); // 網が切れた
        return;
      }
      if (!r.ok) return await refused(r, kind);
      if (!isDisclosure(r.data)) {
        close();
        await reread(); // 形が違う答えは信じず、読み直す
        return;
      }
      const next = r.data;
      qc.setQueryData(DISCLOSURE_KEY, { kind: "ok", data: next });
      close();
      done(next);
    } finally {
      sending.current = false;
      setBusy(false);
    }
  };

  const published = (next: OpsDisclosure) => {
    const live = next.versions.find((v) => v.state === "live");
    notify(`${live ? versionLabel(live.version) : "新しい版"}を出しました`, {
      description: "全社にお知らせを送りました",
    });
  };

  /** 置いてある雛形の PDF を新しい窓で開く（http か https の署名つきの URL だけ） */
  const openDpa = async (): Promise<void> => {
    if (opening.current) return;
    opening.current = true;
    try {
      const r = await readDpaFile();
      if (!r.ok) {
        if (r.status === 401) return setRelogin(true);
        if (r.status === 404) return await closeWith(PDF_MISSING);
        notify(PDF_FAILED);
        return;
      }
      const url = signedUrlOf(r.data);
      if (url) window.open(url, "_blank", "noopener");
      else notify(PDF_FAILED);
    } catch {
      notify(PDF_FAILED); // 網が切れた
    } finally {
      opening.current = false;
    }
  };

  const draft = draftOf(data);
  const cancel = () => {
    if (!busy) close();
  };

  return (
    <>
      <OpsDisclosureView
        {...toViewProps(data)}
        onPublish={() => {
          if (draft) setOpen({ kind: "publish", draft });
        }}
        onRevert={(label) => {
          const target = data.versions.find((v) => v.state === "old" && versionLabel(v.version) === label);
          if (target) setOpen({ kind: "revert", target });
        }}
        onAddSubprocessor={() => {
          setForm(EMPTY_SUB_FORM);
          setOpen({ kind: "sub" });
        }}
        onPlaceDpa={() => setOpen({ kind: "dpa" })}
        onOpenDpa={() => void openDpa()}
      />
      {open?.kind === "dpa" ? (
        <DpaPlacer
          data={data}
          onClose={close}
          onPlaced={(next) => {
            qc.setQueryData(DISCLOSURE_KEY, { kind: "ok", data: next });
            close();
            notify(`DPA の雛形の${next.dpa ? versionLabel(next.dpa.version) : "新しい版"}を置きました`, {
              description: "新しい版を出すと、会社に出ます",
            });
          }}
          onReread={(text) => {
            if (text) return void closeWith(text);
            close();
            void reread();
          }}
          onDenied={() => void closeWith(READONLY_TITLE)}
          onLogin={() => setRelogin(true)}
        />
      ) : null}
      {open?.kind === "publish" ? (
        <PublishConfirm
          title={`${versionLabel(open.draft.version)}を出す`}
          changed={open.draft.summary}
          error={error?.text ?? null}
          errorNames={error?.names ?? []}
          busy={busy}
          onCancel={cancel}
          onSubmit={() => void send("publish", () => publishVersion(open.draft.content_hash), published)}
        />
      ) : null}
      {open?.kind === "revert" ? (
        <PublishConfirm
          title={`${versionLabel(open.target.version)}に戻す`}
          changed={`${versionLabel(open.target.version)}の中身（${open.target.summary}）を、新しい版として出します`}
          error={error?.text ?? null}
          busy={busy}
          onCancel={cancel}
          onSubmit={() => {
            const id = open.target.id;
            if (id) void send("revert", () => revertVersion(id), published);
          }}
        />
      ) : null}
      {open?.kind === "sub" ? (
        <SubprocessorDialog
          form={form}
          onChange={(key, value) => setForm({ ...form, [key]: value })}
          minEffective={minEffective(data)}
          noticeDays={data.notice_days}
          error={error?.text ?? null}
          busy={busy}
          onCancel={cancel}
          onSubmit={() => {
            if (subFormBlank(form)) return;
            void send(
              "sub",
              () => addSubprocessor(subBody(form)),
              () => notify("サブプロセッサを足しました", { description: "新しい版を出すと、全社に知らせます" }),
            );
          }}
        />
      ) : null}
    </>
  );
}
