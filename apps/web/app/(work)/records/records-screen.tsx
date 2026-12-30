"use client";
// 台帳 /records（K-2019）の中身。題とタブは外の枠（app/(work)/(ledger)/layout.tsx・K-2035）が持ち、読み中・読めない時も出したまま。見た目は下絵と同じ部品（features/V2/records/views.tsx の RecordsView）に、口の答えを渡す。
//   読む：台帳の形 1 回・一覧 1 回（./use-records）。自分のAI の案（./use-advice）・リストを取り込む小窓（./use-list-import）・1 件を足す小窓（./use-record-add・K-2064）
import { Button, Callout, Empty, LoadingBody, Row, TextLink } from "@/components/k";
import { aiNameOf, isMemberField, type LedgerA, type RecordList } from "@/features/V2/records/answer";
import { ListImportDialog } from "@/features/V2/records/list-import";
import { RecordFormDialog } from "@/features/V2/records/record-form";
import { recordsViewOf } from "@/features/V2/records/to-props";
import { RecordsView } from "@/features/V2/records/views";
import { pageText, type LedgerBoard } from "./read";
import { useAdvice } from "./use-advice";
import { useListImport } from "./use-list-import";
import { usePeople } from "./use-people";
import { useRecordAdd } from "./use-record-add";
import { SCREEN, useRecords, type RecordsApi } from "./use-records";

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
  const add = useRecordAdd({ ledger, onAdded: api.reloadList });
  const { people, names } = usePeople(add.isOpen || (!list.meta.shared && ledger.fields.some(isMemberField)), SCREEN);
  return (
    <>
      <RecordsView
        key={ledger.id}
        {...recordsViewOf(board.defs, ledger, list, board.meta.ai, names)}
        onImport={imp.open}
        onAdd={add.open}
        onSwitch={api.switchTo}
        onFilter={advice.onFilter}
        onDeal={advice.onDeal}
        onSelf={advice.onSelf}
        adviceBusy={advice.busy}
      />
      {imp.dialog ? <ListImportDialog {...imp.dialog} /> : null}
      {add.dialog ? <RecordFormDialog {...add.dialog} people={people} /> : null}
    </>
  );
}

export function RecordsScreen() {
  const api = useRecords();
  const s = api.state;
  if (s.kind === "loading") return <LoadingBody shape="list" />;
  if (s.kind === "failed") {
    const { reload } = s;
    return (
      <>
        <Callout tone="danger">{pageText(s.code)}</Callout>
        {reload ? (
          <Row>
            <Button variant="outlined" onClick={reload}>
              もう一度読む
            </Button>
          </Row>
        ) : null}
      </>
    );
  }
  if (s.kind === "none")
    return (
      <Empty title="まだ台帳がありません" action={<TextLink href="/settings/ledgers">台帳の形を決める</TextLink>}>
        台帳は、グループごとに段階と項目を決めてから使います。
      </Empty>
    );
  return <Board key={s.ledger.id} api={api} board={s.board} ledger={s.ledger} list={s.list} />;
}
