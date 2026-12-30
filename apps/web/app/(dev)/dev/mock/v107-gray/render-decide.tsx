"use client";
// 下絵（K-2070）：上位の承認（M-06・D-128.87）と、判断を仰がれた（M-07・D-128.34・D-128.89）。
//   承認待ちの 1 つの頁に両方の行を並べ、札で絞る。行の題名か「中身を見る」でチケットの帯へ移り、帯か行で決めると行が消える。口は呼ばない
import { useState, type MouseEvent, type ReactNode } from "react";
import { Button, Callout, Dialog, Loading, Prose } from "@/components/k";
import { AnswerDialog, AskedBand, type AskedView } from "@/features/F5/decide-more/asked";
import type { DecideFilter, DecideKind, DecideRow } from "@/features/F5/decide-more/model";
import { DecideQueue } from "@/features/F5/decide-more/queue";
import { UpperBand, UpperConfirm, UpperReturn, type UpperView } from "@/features/F5/decide-more/upper";
import { ArtifactCardMore } from "@/features/F5/more/artifact";
import type { Theme } from "@/lib/theme";
import { ASK, ASKED_ROWS, ASK_ID, JD207, UPPER, UPPER_ROWS } from "./decide-sample";
import { QueueFrame, TicketFrame, useAfter } from "./render-decide-frame";

const RESUME_MS = 1800;
type Load = "ready" | "wait" | "failed";
type Open = { act: "approve" | "return" | "answer"; id: string } | null;
interface Outcome {
  view: Exclude<UpperView, "mine" | "others"> | Exclude<AskedView, "mine" | "others">;
  text: string;
}

function UpperArtifact({ text }: { text: string }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <ArtifactCardMore version={1} text={text} dryRun={false} onOpen={() => setOpen(true)} />
      <Dialog title="成果物" open={open} onOpenChange={setOpen}>
        <Prose>{text}</Prose>
      </Dialog>
    </>
  );
}

/** 決める人の側：一覧 → 中身 → 決める → 続き */
function Decide({
  theme,
  first,
  start,
  load = "ready",
}: {
  theme: Theme;
  first: DecideKind;
  start: readonly DecideRow[];
  load?: Load;
}) {
  const [state, setState] = useState<Load>(load);
  const [rows, setRows] = useState(start);
  const [filter, setFilter] = useState<DecideFilter>(first);
  const [ticket, setTicket] = useState<string | null>(null);
  const [open, setOpen] = useState<Open>(null);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState<Readonly<Record<string, Outcome>>>({});
  const [last, setLast] = useState<string | null>(null);
  const answer = useAfter();
  const resume = useAfter();

  const settle = (id: string, outcome: Outcome) => {
    setBusy(true);
    answer.after(() => {
      setBusy(false);
      setOpen(null);
      setRows((cur) => cur.filter((r) => r.id !== id));
      setDone((cur) => ({ ...cur, [id]: outcome }));
      setLast(id);
      if (outcome.view === "resuming")
        resume.after(() => setDone((cur) => ({ ...cur, [id]: { ...outcome, view: "made" } })), RESUME_MS);
    });
  };
  const show = (id: string) => {
    setLast(null);
    setTicket(id);
  };
  // 行の題名・「中身を見る」は本番と同じリンク（/tickets/<id>）。下絵の中では頁を移らず、この場でチケットを開く
  const catchLink = (e: MouseEvent<HTMLDivElement>) => {
    const href = e.target instanceof Element ? e.target.closest("a[href]")?.getAttribute("href") : null;
    const row = rows.find((r) => href === `/tickets/${r.id}`);
    if (!row) return;
    e.preventDefault();
    show(row.id);
  };

  const upper = open ? UPPER[open.id] : undefined;
  const toggle = (o: boolean) => {
    if (!o) setOpen(null);
  };
  const dialogs: ReactNode = (
    <>
      {upper && open ? (
        <>
          <UpperConfirm
            c={upper.c}
            open={open.act === "approve"}
            busy={busy}
            onOpenChange={toggle}
            onConfirm={() => settle(open.id, { view: "approved", text: `${upper.c.number} を認めました` })}
          />
          <UpperReturn
            c={upper.c}
            open={open.act === "return"}
            busy={busy}
            onOpenChange={toggle}
            onSend={(reason) => settle(open.id, { view: "returned", text: reason })}
          />
        </>
      ) : null}
      <AnswerDialog
        ask={ASK}
        open={open?.act === "answer"}
        busy={busy}
        onOpenChange={toggle}
        onSend={(text) => settle(ASK_ID, { view: "resuming", text })}
      />
    </>
  );

  if (ticket) {
    const back = (
      <Button variant="outlined" onClick={() => setTicket(null)}>
        承認待ちに戻る
      </Button>
    );
    const outcome = done[ticket];
    const u = UPPER[ticket];
    if (u) {
      const view = outcome?.view === "approved" || outcome?.view === "returned" ? outcome.view : "mine";
      return (
        <TicketFrame
          theme={theme}
          approvals={rows.length}
          ticket={u.ticket}
          stage={view === "mine" ? "承認待ち" : view === "approved" ? "実行中" : "作業中"}
          band={
            <UpperBand
              c={u.c}
              view={view}
              reason={outcome?.text ?? ""}
              onApprove={() => setOpen({ act: "approve", id: ticket })}
              onReturn={() => setOpen({ act: "return", id: ticket })}
              after={back}
            />
          }
          below={<UpperArtifact text={u.artifact} />}
        >
          {dialogs}
        </TicketFrame>
      );
    }
    const view = outcome?.view === "resuming" || outcome?.view === "made" ? outcome.view : "mine";
    return (
      <TicketFrame
        theme={theme}
        approvals={rows.length}
        ticket={JD207}
        stage="作業中"
        band={
          <AskedBand
            ask={ASK}
            view={view}
            answer={outcome?.text ?? ""}
            onAnswer={() => setOpen({ act: "answer", id: ticket })}
            after={back}
          />
        }
      >
        {dialogs}
      </TicketFrame>
    );
  }

  const outcome = last ? done[last] : undefined;
  const notice = (id: string, o: Outcome): string => {
    if (o.view === "approved") return o.text;
    if (o.view === "returned") return `${UPPER[id]?.c.number ?? ""} を差し戻しました。担当者に戻りました`;
    if (o.view === "resuming") return `${ASK.number} に答えました。${ASK.asker}が続きを作っています`;
    return `${ASK.number} の続きができました`;
  };
  const total = state === "ready" ? rows.length : state === "wait" ? null : undefined;
  return (
    <QueueFrame
      theme={theme}
      total={total}
      onNext={() => {
        const next = rows[0];
        if (next) show(next.id);
      }}
    >
      {state === "wait" ? <Loading shape="table" label="承認待ちを読み込んでいます" /> : null}
      {state === "failed" ? (
        <div className="k-state" role="alert">
          <p className="k-state-body">承認待ちを読み込めませんでした。もう一度お試しください</p>
          <div className="k-state-actions">
            <Button
              onClick={() => {
                setState("wait");
                answer.after(() => setState("ready"));
              }}
            >
              もう一度
            </Button>
          </div>
        </div>
      ) : null}
      {state === "ready" ? (
        <>
          {last && outcome ? (
            <Callout>
              {notice(last, outcome)}{" "}
              <Button size="sm" variant="ghost" onClick={() => show(last)}>
                チケットを見る
              </Button>
            </Callout>
          ) : null}
          <div onClickCapture={catchLink}>
            <DecideQueue
              rows={rows}
              filter={filter}
              onFilter={setFilter}
              acts={{
                busy: busy ? (open?.id ?? null) : null,
                onApprove: (r) => setOpen({ act: "approve", id: r.id }),
                onReturn: (r) => setOpen({ act: "return", id: r.id }),
                onAnswer: (r) => setOpen({ act: "answer", id: r.id }),
              }}
            />
          </div>
        </>
      ) : null}
      {dialogs}
    </QueueFrame>
  );
}

const ALL: readonly DecideRow[] = [...UPPER_ROWS, ...ASKED_ROWS];
type View = (p: { theme: Theme }) => ReactNode;

/** 決められない人：担当者の佐藤が、上位の承認を待つ（押す所は出さない） */
const UpperDenied: View = ({ theme }) => {
  const u = UPPER["jd-204"];
  return u ? (
    <TicketFrame
      theme={theme}
      viewer="佐藤"
      ticket={u.ticket}
      stage="承認待ち"
      band={<UpperBand c={u.c} view="others" />}
      below={<UpperArtifact text={u.artifact} />}
    />
  ) : null;
};
/** 答えられない人：聞かれていない鈴木が見る（問いだけ読める） */
const AskedDenied: View = ({ theme }) => (
  <TicketFrame theme={theme} viewer="鈴木" ticket={JD207} stage="作業中" band={<AskedBand ask={ASK} view="others" />} />
);

export const DECIDE_VIEWS: Readonly<Record<string, View>> = {
  "v107-upper": ({ theme }) => <Decide theme={theme} first="upper" start={ALL} />,
  "v107-upper-empty": ({ theme }) => <Decide theme={theme} first="upper" start={ASKED_ROWS} />,
  "v107-upper-failed": ({ theme }) => <Decide theme={theme} first="upper" start={ALL} load="failed" />,
  "v107-upper-wait": ({ theme }) => <Decide theme={theme} first="upper" start={ALL} load="wait" />,
  "v107-upper-denied": UpperDenied,
  "v107-asked": ({ theme }) => <Decide theme={theme} first="asked" start={ALL} />,
  "v107-asked-empty": ({ theme }) => <Decide theme={theme} first="asked" start={UPPER_ROWS} />,
  "v107-asked-failed": ({ theme }) => <Decide theme={theme} first="asked" start={ALL} load="failed" />,
  "v107-asked-wait": ({ theme }) => <Decide theme={theme} first="asked" start={ALL} load="wait" />,
  "v107-asked-denied": AskedDenied,
};
