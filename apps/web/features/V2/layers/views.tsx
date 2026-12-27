// グループ（メンバーの中）の画面（K-2008）。専用の画面は持たず、メンバーの画面の上に小窓が開く（D-128.47）。
//   メンバーの画面と小窓は、もう在る本物の部品（features/F10/members・前の段の下絵 f10 の gr-*）をそのまま使う。ここは並べるだけ。
//   後ろの頁は、ほかの「ワークスペースの管理」の下絵と同じ作り：題と、その横の「何をする所か」の 1 行 → 本文。
//   会社の帯（ENGINE BASE／ワークスペースの管理）と管理の中のメニューは、下見の外枠（管理の枠）が出す。頁の中には置かない
import { ErrorState, PAGE_ERROR, type ColorKey } from "@/components/k";
import "@/components/k/me-sub.css";
import { GroupDialog } from "@/features/F10/members/group-dialogs";
import { LayersDialog } from "@/features/F10/members/group-dialogs";
import { ReorderDialog } from "@/features/F10/members/group-dialogs";
import { type GroupFormErrors } from "@/features/F10/members/group-dialogs";
import { type GroupFormValues } from "@/features/F10/members/group-dialogs";
import { type GroupPerson } from "@/features/F10/members/group-dialogs";
import { type LayerRow } from "@/features/F10/members/group-dialogs";
import { type OrderRow } from "@/features/F10/members/group-dialogs";
import { MembersPage, type GroupData } from "@/features/F10/members/views";

const idle = (): void => undefined;

/** 開いている小窓（無ければメンバーの画面だけ）。edit の key は、直しているグループの鍵 */
export type LayersDialogState =
  | { kind: "add"; values: GroupFormValues; errors?: GroupFormErrors; newLayer?: string }
  | { kind: "edit"; values: GroupFormValues; memberCount: number; key?: string }
  | { kind: "order"; rows: readonly OrderRow[] }
  | { kind: "layers"; rows: readonly LayerRow[] };

/** 押した時の口（下絵の入れ物 flow.tsx が渡す。渡さなければ描くだけ） */
export interface LayersActs {
  /** 層の名前の並び・マネージャーとメンバーの候補 */
  layers: readonly string[];
  people: readonly GroupPerson[];
  candidates: readonly GroupPerson[];
  /** メンバーの画面：グループの開け閉め・［＋ グループ］・見出しの「直す」・［並びを替える］ */
  onToggle: (key: string) => void;
  onAddGroup: () => void;
  onEditGroup: (key: string) => void;
  onReorder: () => void;
  /** 足す・直す小窓の欄 */
  onValues: (patch: Partial<GroupFormValues>) => void;
  onNewLayer: (label: string) => void;
  onEditLayers: () => void;
  /** 足す・保存する／やめる・×・Esc */
  onSubmit: () => void;
  onCancel: () => void;
  /** 並びを替える・層の小窓の上へ・下へ */
  onMove: (i: number, by: -1 | 1) => void;
  onLayerName: (i: number, v: string) => void;
  onAddLayer: () => void;
}

export interface LayersViewProps {
  groups: readonly GroupData[];
  /** 開いているグループの鍵 */
  open: readonly string[];
  dialog?: LayersDialogState;
  acts?: LayersActs;
}

function LayersDialogView({ d, a }: { d: LayersDialogState; a: LayersActs | undefined }) {
  // 足す・直す小窓につなぐ口（入れ物が在る時だけ）
  const form = a
    ? {
        layers: a.layers,
        people: a.people,
        candidates: a.candidates,
        onName: (name: string) => a.onValues({ name }),
        onCode: (code: string) => a.onValues({ code }),
        onLayer: (layer: string) => a.onValues({ layer }),
        onNewLayer: a.onNewLayer,
        onManager: (id: string | null) => a.onValues({ manager: id ?? "" }),
        onQuery: (query: string) => a.onValues({ query }),
        onAddMember: (id: string) => a.onValues({ members: [...membersOf(d), id], query: "" }),
        onRemoveMember: (id: string) => a.onValues({ members: membersOf(d).filter((m) => m !== id) }),
        onTone: (tone: ColorKey) => a.onValues({ tone }),
        onSubmit: a.onSubmit,
        onCancel: a.onCancel,
        onEditLayers: a.onEditLayers,
      }
    : {};
  const foot = a ? { onSave: a.onSubmit, onCancel: a.onCancel } : {};
  switch (d.kind) {
    case "add":
      return (
        <GroupDialog
          mode="add"
          open
          values={d.values}
          {...(d.errors ? { errors: d.errors } : {})}
          {...(d.newLayer !== undefined ? { newLayer: d.newLayer } : {})}
          {...form}
        />
      );
    case "edit":
      return <GroupDialog mode="edit" open values={d.values} memberCount={d.memberCount} {...form} />;
    case "order":
      return <ReorderDialog open rows={d.rows} {...(a ? { onMove: a.onMove } : {})} {...foot} />;
    case "layers":
      return (
        <LayersDialog
          open
          rows={d.rows}
          {...(a ? { onName: a.onLayerName, onMove: a.onMove, onAddLayer: a.onAddLayer } : {})}
          {...foot}
        />
      );
  }
}

/** 足す・直す小窓のメンバーの札（ほかの小窓では空） */
function membersOf(d: LayersDialogState): readonly string[] {
  return d.kind === "add" || d.kind === "edit" ? d.values.members : [];
}

export function LayersView({ groups, open, dialog, acts }: LayersViewProps) {
  return (
    <>
      <MembersPage
        groups={groups}
        open={open}
        {...(acts
          ? {
              onToggle: acts.onToggle,
              onAddGroup: acts.onAddGroup,
              onEditGroup: acts.onEditGroup,
              onReorder: acts.onReorder,
            }
          : {})}
      />
      {dialog ? <LayersDialogView d={dialog} a={acts} /> : null}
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
