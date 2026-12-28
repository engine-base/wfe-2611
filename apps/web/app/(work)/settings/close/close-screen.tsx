"use client";
// 退会する（/settings/close・K-2027）の入れ物。getWorkspaceClosure を 1 回読み → 下絵と同じ部品 AccountCloseView に値と押したときの関数を渡す。
//   申し込む：名前を打って［退会する］→ requestWorkspaceClosure を 1 回（送っている間は送らない）。
//     200 → 「退会しました」（読み直さない）。本人確認の取り直しが要る → StepUp → 通れば同じ体で 1 回だけ送り直す・やめたら名前の小窓に戻る
//     （打った字は残す。次に押したら送らずに取り直しから）。E-WS-030・422 → 欄の下に口の文。E-WS-040・E-WS-043 → 小窓を閉じて読み直す。
//     403 → 権限が無い形。503・網の切れ → 小窓の中に赤い知らせ。
//   取り消す：cancelWorkspaceClosure。200 → 読み直して知らせ。E-WS-042 → 読み直す（知らせ無し）。E-WS-041 → 口の文を出して読み直す
import { useRef, useState, type ReactNode } from "react";
import { Button, ErrorState, LoadingBody, PageBody, PageHeader, Row } from "@/components/k";
import { StepUp } from "@/features/F1/security/step-up";
import { AdminFrame } from "@/features/F10/ws/admin-frame";
import { downText, type DeletionOutcome } from "@/features/F10/ws/use-deletion";
import {
  CANCELLED_TEXT,
  OVERDUE_TEXT,
  pendingText,
  stageOf,
  startedText,
  type ClosureAnswer,
} from "@/features/V2/account-close/close-shape";
import { AccountCloseView, type ClosePending, type CloseStep } from "@/features/V2/account-close/views";
import { SCREEN, cancelClosure, startClosure, useClosure } from "./use-closure";

const TITLE = "退会する";
const TITLE_ID = "account-close-title";
const REQUEST_REASON = "退会する前に、本人か確かめます";
const CANCEL_REASON = "退会の手続きを取り消す前に、本人か確かめます";
/** 小窓を閉じて読み直す断り（すでに退会の手続き中・前からの消す手続き中） */
const REREAD = new Set(["E-WS-040", "E-WS-043"]);
const NOT_PENDING = "E-WS-042";
const TOO_LATE = "E-WS-041";

/** 口を 1 回だけ送る。本人確認の取り直しを求められたら小窓を開き、通ったら 1 回だけ送り直す。
 *  取り直しをやめた後にもう一度押した時は、送らずに取り直しの小窓から（前の送りを繰り返さない） */
function useGuardedSend(run: () => Promise<DeletionOutcome>, settled: (r: DeletionOutcome) => Promise<void>) {
  const [busy, setBusy] = useState(false);
  const [asking, setAsking] = useState(false);
  const locked = useRef(false);
  const owed = useRef(false);
  const fire = async (verified: boolean): Promise<void> => {
    if (locked.current) return;
    if (owed.current && !verified) return setAsking(true);
    locked.current = true;
    setBusy(true);
    try {
      const r = await run();
      owed.current = r.kind === "step_up";
      if (r.kind === "step_up" && !verified) setAsking(true);
      else await settled(r);
    } finally {
      locked.current = false;
      setBusy(false);
    }
  };
  return {
    busy,
    asking,
    send: () => void fire(false),
    verified: () => {
      setAsking(false);
      void fire(true);
    },
    dropped: () => setAsking(false),
  };
}

/** 管理の枠（会社の帯・中のメニュー）。読み中・読めない時は known＝false：管理者と分かっている人には中のメニューを出したまま（K-2036） */
const Admin = ({ known = true, children }: { known?: boolean; children: ReactNode }) => (
  <AdminFrame active="close" known={known}>
    <div className="k-inv-fill">{children}</div>
  </AdminFrame>
);

export function CloseScreen() {
  const q = useClosure();
  const [denied, setDenied] = useState(false);
  if (denied || q.data?.kind === "denied") return <AccountCloseView step="check" workspace="" typed="" denied />;
  if (q.isPending)
    return (
      <Admin known={false}>
        <PageBody labelledBy={TITLE_ID}>
          <PageHeader id={TITLE_ID} title={TITLE} />
          <LoadingBody label="退会の手続きを読み込んでいます…" shape="lines" />
        </PageBody>
      </Admin>
    );
  if (q.data?.kind !== "ok")
    return (
      <Admin known={false}>
        <PageBody labelledBy={TITLE_ID}>
          <PageHeader id={TITLE_ID} title={TITLE} />
          <ErrorState code={q.data?.code ?? "E-PAGE-007"} />
          <Row>
            <Button variant="outlined" loading={q.isFetching} onClick={() => void q.refetch()}>
              もう一度読む
            </Button>
          </Row>
        </PageBody>
      </Admin>
    );
  return (
    <Admin>
      <CloseFlow answer={q.data.data} reread={async () => void (await q.refetch())} onDenied={() => setDenied(true)} />
    </Admin>
  );
}

interface CloseFlowProps {
  answer: ClosureAnswer;
  reread: () => Promise<void>;
  onDenied: () => void;
}

function CloseFlow({ answer, reread, onDenied }: CloseFlowProps) {
  const name = answer.workspace.name;
  const [step, setStep] = useState<CloseStep>("check");
  const [typed, setTyped] = useState("");
  const [error, setError] = useState<string | undefined>();
  const [notice, setNotice] = useState<string | undefined>();
  const [info, setInfo] = useState<string | undefined>();
  const [cancelNotice, setCancelNotice] = useState<string | undefined>();

  const back = (): void => {
    setTyped("");
    setError(undefined);
    setNotice(undefined);
    setStep("check");
  };

  const request = useGuardedSend(
    () => {
      setError(undefined);
      setNotice(undefined);
      return startClosure(typed);
    },
    async (r) => {
      if (r.kind === "ok") return setStep("done");
      if (r.kind === "forbidden") return onDenied();
      if (r.kind === "conflict" && REREAD.has(r.code)) {
        back();
        return reread();
      }
      if (r.kind === "conflict" || r.kind === "invalid") return setError(r.text);
      if (r.kind !== "signed_out") setNotice(r.kind === "down" ? r.text : downText());
    },
  );

  const cancel = useGuardedSend(
    () => {
      setCancelNotice(undefined);
      setInfo(undefined);
      return cancelClosure();
    },
    async (r) => {
      if (r.kind === "forbidden") return onDenied();
      if (r.kind === "ok" || r.kind === "conflict") {
        if (r.kind === "ok") setInfo(CANCELLED_TEXT);
        else if (r.code === TOO_LATE) setCancelNotice(r.text);
        else if (r.code !== NOT_PENDING) setCancelNotice(r.text);
        return reread();
      }
      if (r.kind !== "signed_out") setCancelNotice(r.kind === "step_up" ? downText() : r.text);
    },
  );

  const stage = step === "done" ? "check" : stageOf(answer);
  const c = answer.closure;
  const pending: ClosePending | undefined =
    stage === "pending" || stage === "overdue"
      ? {
          text: stage === "overdue" || c.erase_at === null ? OVERDUE_TEXT : pendingText(name, c.erase_at),
          started: startedText(c.requested_by?.name ?? null, c.requested_at),
          overdue: stage === "overdue",
          onCancel: cancel.send,
          cancelBusy: cancel.busy,
          ...(cancelNotice ? { notice: cancelNotice } : {}),
        }
      : undefined;

  return (
    <>
      <AccountCloseView
        step={request.asking && step === "confirm" ? "check" : step}
        workspace={name}
        typed={typed}
        cancelHref="/members"
        onNext={() => {
          setInfo(undefined);
          setStep("confirm");
        }}
        onBack={() => {
          if (!request.busy) back();
        }}
        onTyped={(text) => {
          setTyped(text);
          setError(undefined);
        }}
        onClose={() => {
          if (typed === name) request.send();
        }}
        busy={request.busy}
        legacy={stage === "legacy"}
        {...(error ? { error } : {})}
        {...(notice ? { notice } : {})}
        {...(info ? { info } : {})}
        {...(pending ? { pending } : {})}
      />
      <StepUp
        open={request.asking}
        reason={REQUEST_REASON}
        screenId={SCREEN}
        onDone={request.verified}
        onCancel={request.dropped}
      />
      <StepUp
        open={cancel.asking}
        reason={CANCEL_REASON}
        screenId={SCREEN}
        onDone={cancel.verified}
        onCancel={cancel.dropped}
      />
    </>
  );
}
