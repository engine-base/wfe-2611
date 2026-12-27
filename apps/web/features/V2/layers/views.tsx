// グループ（メンバーの中）の画面（K-2008）。専用の画面は持たず、メンバーの画面の上に小窓が開く（D-128.47）。
//   メンバーの画面と小窓は、もう在る本物の部品（features/F10/members・前の段の下絵 f10 の gr-*）をそのまま使う。ここは並べるだけ。
//   後ろの頁は、ほかの「ワークスペースの管理」の下絵と同じ作り：題と、その横の「何をする所か」の 1 行 → 本文。
//   会社の帯（ENGINE BASE／ワークスペースの管理）と管理の中のメニューは、下見の外枠（管理の枠）が出す。頁の中には置かない
import { ErrorState, PAGE_ERROR } from "@/components/k";
import "@/components/k/me-sub.css";
import { GroupDialog } from "@/features/F10/members/group-dialogs";
import { LayersDialog } from "@/features/F10/members/group-dialogs";
import { ReorderDialog } from "@/features/F10/members/group-dialogs";
import { type GroupFormErrors } from "@/features/F10/members/group-dialogs";
import { type GroupFormValues } from "@/features/F10/members/group-dialogs";
import { type LayerRow } from "@/features/F10/members/group-dialogs";
import { type OrderRow } from "@/features/F10/members/group-dialogs";
import { MembersPage, type GroupData } from "@/features/F10/members/views";

const idle = (): void => undefined;

/** 開いている小窓（無ければメンバーの画面だけ） */
export type LayersDialogState =
  | { kind: "add"; values: GroupFormValues; errors?: GroupFormErrors; newLayer?: string }
  | { kind: "edit"; values: GroupFormValues; memberCount: number }
  | { kind: "order"; rows: readonly OrderRow[] }
  | { kind: "layers"; rows: readonly LayerRow[] };

export interface LayersViewProps {
  groups: readonly GroupData[];
  /** 開いているグループの鍵 */
  open: readonly string[];
  dialog?: LayersDialogState;
}

function LayersDialogView({ d }: { d: LayersDialogState }) {
  switch (d.kind) {
    case "add":
      return (
        <GroupDialog
          mode="add"
          open
          values={d.values}
          {...(d.errors ? { errors: d.errors } : {})}
          {...(d.newLayer !== undefined ? { newLayer: d.newLayer } : {})}
        />
      );
    case "edit":
      return <GroupDialog mode="edit" open values={d.values} memberCount={d.memberCount} />;
    case "order":
      return <ReorderDialog open rows={d.rows} />;
    case "layers":
      return <LayersDialog open rows={d.rows} />;
  }
}

export function LayersView({ groups, open, dialog }: LayersViewProps) {
  return (
    <>
      <MembersPage groups={groups} open={open} />
      {dialog ? <LayersDialogView d={dialog} /> : null}
    </>
  );
}

/** グループを作る・直す権限が無い人（メンバー・閲覧のみ）が道を直に開いたとき。外の箱は本体の管理の頁の「権限なし」と同じ（features/F10/ws/audit-screen.tsx） */
export function LayersNoAccessView({ onAsk }: { onAsk?: () => void }) {
  return (
    <section className="k-root k-page k-me-page k-inv-page" aria-label="グループ">
      <ErrorState code={PAGE_ERROR.forbidden} heading={1} acts={[onAsk ?? idle, "/tickets"]} />
    </section>
  );
}
