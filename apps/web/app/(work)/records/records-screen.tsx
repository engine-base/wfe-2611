"use client";
// 台帳 /records（K-2019）。見た目は下絵と同じ部品（features/V2/records/views.tsx の RecordsView）に、口の答えを渡す。
//   読む：台帳の形 1 回・一覧 1 回（./use-records）。自分のAI の案（./use-advice）・リストを取り込む小窓（./use-list-import）
import { Button, Callout, Empty, PageBody, PageHeader, PageLoading, Row, TextLink } from "@/components/k";
import { ShellFrame } from "@/features/F4/create-ticket/shell-host";
import { aiNameOf, type LedgerA, type RecordList } from "@/features/V2/records/answer";
import { ListImportDialog } from "@/features/V2/records/list-import";
import { recordsViewOf } from "@/features/V2/records/to-props";
import { RecordsView } from "@/features/V2/records/views";
import { pageText, type LedgerBoard } from "./read";
import { useAdvice } from "./use-advice";
import { useListImport } from "./use-list-import";
import { useRecords, type RecordsApi } from "./use-records";

const LABEL = "台帳";
const TITLE_ID = "records-title";

/** 題だけの頁（読めない時・台帳が無い時） */
function Plain({ children }: { children: React.ReactNode }) {
  return (
    <PageBody labelledBy={TITLE_ID}>
      <PageHeader id={TITLE_ID} title={LABEL} />
      {children}
    </PageBody>
  );
}

function Board(p: { api: RecordsApi; board: LedgerBoard; ledger: LedgerA; list: RecordList }) {
  const { api, board, ledger, list } = p;
  const ai = aiNameOf(board.meta.ai);
  const aiStopped = board.meta.ai?.stopped === true;
  const advice = useAdvice({
    ledgerId: ledger.id,
    list,
    ai,
    aiStopped,
    reloadList: api.reloadList,
    patchList: api.patchList,
  });
  const imp = useListImport({
    defs: board.defs,
    ledgerId: ledger.id,
    ai,
    aiStopped,
    maxRows: list.meta.import_max,
    onImported: (id) => (id === ledger.id ? void api.reloadList() : api.switchTo(id)),
  });
  return (
    <>
      <RecordsView
        key={ledger.id}
        {...recordsViewOf(board.defs, ledger, list, board.meta.ai)}
        onImport={imp.open}
        onSwitch={api.switchTo}
        onFilter={advice.onFilter}
        onDeal={advice.onDeal}
        onSelf={advice.onSelf}
        adviceBusy={advice.busy}
      />
      {imp.dialog ? <ListImportDialog {...imp.dialog} /> : null}
    </>
  );
}

function Body() {
  const api = useRecords();
  const s = api.state;
  if (s.kind === "loading") return <PageLoading title={LABEL} shape="list" />;
  if (s.kind === "failed") {
    const { reload } = s;
    return (
      <Plain>
        <Callout tone="danger">{pageText(s.code)}</Callout>
        {reload ? (
          <Row>
            <Button variant="outlined" onClick={reload}>
              もう一度読む
            </Button>
          </Row>
        ) : null}
      </Plain>
    );
  }
  if (s.kind === "none")
    return (
      <Plain>
        <Empty title="まだ台帳がありません" action={<TextLink href="/settings/ledgers">台帳の形を決める</TextLink>}>
          台帳は、グループごとに段階と項目を決めてから使います。
        </Empty>
      </Plain>
    );
  return <Board api={api} board={s.board} ledger={s.ledger} list={s.list} />;
}

export function RecordsScreen() {
  return (
    <ShellFrame screen="records" crumbs={[{ label: LABEL }]}>
      <Body />
    </ShellFrame>
  );
}
