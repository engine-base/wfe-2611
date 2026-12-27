// グループ（メンバーの中）の画面（K-2008）。専用の画面は持たず、メンバーの画面の上に小窓が開く（D-128.47）。
//   メンバーの画面と小窓は、もう在る本物の部品（features/F10/members・前の段の下絵 f10 の gr-*）をそのまま使う。ここは並べるだけ。
//   後ろの頁は、ほかの「ワークスペースの管理」の下絵と同じ作り：題と、その横の「何をする所か」の 1 行 → 本文。
//   今の本番の会社の帯（ENGINE BASE／ワークスペースの管理）と頁の中の第 2 ナビは置かない
//   （下見では「ワークスペースの管理」の中の入口が左のメニューに並ぶので、頁の中にもう 1 本置くと、いまの場所の印が 2 か所で食い違う）
import { ErrorState, PAGE_ERROR, PageBody } from "@/components/k";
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

/** グループを作る・直す権限が無い人（メンバー・閲覧のみ）が道を直に開いたとき */
export function LayersNoAccessView({ onAsk }: { onAsk?: () => void }) {
  return (
    <PageBody>
      <ErrorState code={PAGE_ERROR.forbidden} heading={1} acts={[onAsk ?? idle, "/tickets"]} />
    </PageBody>
  );
}
