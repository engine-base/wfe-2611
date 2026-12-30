"use client";
// 台帳の 1 件 /records/:id（K-2019）。見た目は下絵と同じ部品（features/V2/record-detail/views.tsx の RecordDetailView）に、口の答えを渡す。
//   読む：1 件・同じ台帳の一覧・台帳の形を 1 回ずつ（./use-record）。「次の段階へ」は口の答えを待ってから段階を替える。
//   直接編集の小窓（./use-record-edit・K-2064）・追加項目の小窓（./use-fields-edit）・チケットを付ける／外す（./use-record-links）
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { Button, Callout, PageBody, PageHeader, PageLoading, Row, TextLink, notify } from "@/components/k";
import { PAGE_ERROR } from "@/components/k/error-of";
import { ShellFrame } from "@/features/F4/create-ticket/shell-host";
import { ONCE, SHELL_KEY, readShell } from "@/features/F4/create-ticket/ticket-shell";
import { LinkAddDialog, UnlinkConfirm } from "@/features/F4/links/views";
import { recordDetailOf } from "@/features/V2/record-detail/to-props";
import { RecordDetailView, type RecordMove, type RecordMoveValues } from "@/features/V2/record-detail/views";
import {
  aiNameOf,
  isMemberField,
  todayJst,
  type DetailA,
  type LedgerA,
  type RecordList,
} from "@/features/V2/records/answer";
import { RecordFormDialog } from "@/features/V2/records/record-form";
import { navRoleOfRoleId } from "@/lib/auth/role";
import { pageText, type LedgerBoard } from "../read";
import { usePeople } from "../use-people";
import { useFieldsEdit } from "./use-fields-edit";
import { SCREEN, useRecord, type RecordApi } from "./use-record";
import { useRecordEdit } from "./use-record-edit";
import { useRecordLinks } from "./use-record-links";

const LABEL = "台帳";
const TITLE_ID = "record-detail-title";
const BAD_AMOUNT = "金額は 0 以上の整数で入れてください";
/** 管理者の役（記録への入口を出す） */
const ADMIN = "R1";

/** 見ている人が管理者か。外枠がもう読んだ答え（SHELL_KEY）を見るだけで、ここからは読みに行かない。答えが来るまでは管理者でない側 */
function useIsAdmin(): boolean {
  const shell = useQuery({ queryKey: SHELL_KEY, queryFn: () => readShell(SCREEN), ...ONCE, enabled: false });
  return navRoleOfRoleId(shell.data?.member.role_id) === ADMIN;
}

function Opened(p: { api: RecordApi; detail: DetailA; list: RecordList; board: LedgerBoard; ledger: LedgerA }) {
  const { api, detail, list, board, ledger } = p;
  const admin = useIsAdmin();
  const ai = aiNameOf(board.meta.ai);
  const [moveOpen, setMoveOpen] = useState(false);
  const [moveError, setMoveError] = useState<string | undefined>(undefined);
  const [amountError, setAmountError] = useState<string | undefined>(undefined);
  const fields = useFieldsEdit({
    ledger,
    meta: board.meta,
    reload: async () => {
      await Promise.all([api.reloadDefs(), api.reloadRecord()]);
    },
  });
  const links = useRecordLinks({ detail, put: api.put });
  const editor = useRecordEdit({ api, detail, ledger });
  const { people, names } = usePeople(
    editor.isOpen || (!detail.read_only && ledger.fields.some(isMemberField)),
    SCREEN,
  );

  const amountField = ledger.fields.find((f) => f.role === "amount");
  const closeMove = (): void => {
    setMoveOpen(false);
    setMoveError(undefined);
    setAmountError(undefined);
  };
  const next = detail.next;
  const move: RecordMove | undefined =
    moveOpen && next
      ? {
          to: next.name,
          dateLabel: `${next.name}日`,
          date: todayJst(),
          amountLabel: `${amountField?.name ?? "金額"}（円）`,
          amount: detail.amount === null ? "" : String(detail.amount),
          ai,
          dispatch: next.dispatch.map((d) => ({ id: d.id, title: `${d.assignee.name} → ${d.title}`, note: d.note })),
          plainDate: true,
          ...(amountField ? {} : { noAmount: true }),
          busy: api.busy,
          ...(moveError ? { error: moveError } : {}),
          ...(amountError ? { amountError } : {}),
        }
      : undefined;

  const onMoveDone = async (v: RecordMoveValues): Promise<void> => {
    if (!next) return;
    const amount = v.amount.trim();
    if (amountField && amount !== "" && !/^\d+$/.test(amount)) return setAmountError(BAD_AMOUNT);
    setAmountError(undefined);
    setMoveError(undefined);
    const sent = await api.move({
      version: detail.version,
      stage_id: next.stage_id,
      ...(v.date ? { occurred_on: v.date } : {}),
      ...(amountField && amount !== "" ? { amount: Number(amount) } : {}),
      dispatch_ids: v.dispatchIds,
    });
    if (!sent) return;
    if (sent.kind === "refused") return setMoveError(sent.text);
    closeMove();
    if (sent.kind === "stale") return void notify(sent.text, { type: "error" });
    if (sent.kind === "ok")
      notify(
        `段階を「${next.name}」にしました`,
        sent.dispatched > 0 ? { description: `${ai}が次の仕事を配ります` } : {},
      );
  };

  const view = recordDetailOf(detail, list.rows, ledger, board.meta.ai, admin, names);
  return (
    <RecordDetailView
      {...view}
      {...(move ? { move } : {})}
      {...(fields.edit ? { editFields: fields.edit } : {})}
      linkActs={links.acts}
      acts={{
        onMoveOpen: () => setMoveOpen(true),
        onMoveClose: () => {
          if (!api.busy) closeMove();
        },
        onMoveDone: (v) => void onMoveDone(v),
        onEditOpen: editor.open,
        ...fields.acts,
      }}
      extra={
        <>
          {editor.dialog ? <RecordFormDialog {...editor.dialog} people={people} /> : null}
          <LinkAddDialog
            {...links.add}
            {...(links.addError ? { notice: <Callout tone="danger">{links.addError}</Callout> } : {})}
          />
          {links.unlink ? (
            <UnlinkConfirm
              open={links.unlink.open}
              link={links.unlink.link}
              busy={links.unlink.busy}
              onOpenChange={links.unlink.onOpenChange}
              onConfirm={links.unlink.onConfirm}
              {...(links.unlink.error ? { notice: <Callout tone="danger">{links.unlink.error}</Callout> } : {})}
            />
          ) : null}
        </>
      }
    />
  );
}

/** 読めない時：見つからないなら文と「台帳へ戻る」だけ・ほかは文と「もう一度読む」 */
function Failed({ code, reload }: { code: string; reload?: (() => void) | undefined }) {
  return (
    <PageBody labelledBy={TITLE_ID}>
      <PageHeader id={TITLE_ID} title={LABEL} />
      <Callout tone="danger">{pageText(code)}</Callout>
      <Row>
        {code === PAGE_ERROR.notFound || !reload ? (
          <TextLink href="/records">台帳へ戻る</TextLink>
        ) : (
          <Button variant="outlined" onClick={reload}>
            もう一度読む
          </Button>
        )}
      </Row>
    </PageBody>
  );
}

export function RecordDetailScreen({ id }: { id: string }) {
  const api = useRecord(id);
  const s = api.state;
  const title = s.kind === "ok" ? s.detail.title : null;
  return (
    <ShellFrame
      screen={SCREEN}
      crumbs={title ? [{ label: LABEL, href: "/records" }, { label: title }] : [{ label: LABEL, href: "/records" }]}
    >
      {s.kind === "loading" ? (
        <PageLoading title={LABEL} shape="list" />
      ) : s.kind === "failed" ? (
        <Failed code={s.code} reload={s.reload} />
      ) : (
        <Opened key={s.detail.id} api={api} detail={s.detail} list={s.list} board={s.board} ledger={s.ledger} />
      )}
    </ShellFrame>
  );
}
