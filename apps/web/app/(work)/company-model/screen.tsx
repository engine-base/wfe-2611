"use client";
// ワークスペースの管理 › 会社モデル /company-model（K-2020・K-2048）：下絵 v2-company-model の部品 CompanyModelView に、口の値と「保存する」の動きを渡す入れ物。
//   管理の枠 AdminFrame の中に描く。読み込み中・読めない時も題と枠を出し、管理者と分かっている人には中のメニューを出したまま（K-2036）。
//   見る権限が無い（403）時は枠を出さない（ほかの管理の頁と同じ）。タブは画面の中の切り替えで、道に出さない（下絵のまま）
import { useEffect, type ReactNode } from "react";
import { ErrorState, LoadingBody, NoAccess, PageBody, PageHeader } from "@/components/k";
import { WS_CRUMB } from "@/components/k/crumb-parents";
import { PAGE_ERROR } from "@/components/k/error-of";
import { AdminFrame } from "@/features/F10/ws/admin-frame";
import { ShellFrame } from "@/features/F4/create-ticket/shell-host";
import { CompanyModelView } from "@/features/V2/company-model/views";
import { getToken } from "@/lib/api/client";
import { SCREEN, useCompanyModel } from "./use-company-model";

const PATH = "/company-model";
const LABEL = "会社モデル";
const TITLE_ID = "company-model-title";

const Admin = ({ known = true, children }: { known?: boolean; children: ReactNode }) => (
  <AdminFrame active="model" known={known}>
    <div className="k-inv-fill">{children}</div>
  </AdminFrame>
);

/** 題だけの頁（読み込み中・読めない時）。管理者かはまだ分からないので known＝false */
const Titled = ({ children }: { children: ReactNode }) => (
  <Admin known={false}>
    <PageBody labelledBy={TITLE_ID}>
      <PageHeader id={TITLE_ID} title={LABEL} />
      {children}
    </PageBody>
  </Admin>
);

function Body() {
  const m = useCompanyModel();
  if (m.state === "loading")
    return (
      <Titled>
        <LoadingBody />
      </Titled>
    );
  if (m.state === "failed")
    return m.code === PAGE_ERROR.forbidden ? (
      <NoAccess />
    ) : (
      <Titled>
        <ErrorState code={m.code} />
      </Titled>
    );
  return (
    <Admin>
      <CompanyModelView {...m.view} saving={m.saving} onSaveTemplate={() => m.save()} />
    </Admin>
  );
}

export function CompanyModelScreen() {
  useEffect(() => {
    if (!getToken()) window.location.replace(`/login?next=${encodeURIComponent(PATH)}`);
  }, []);
  return (
    <ShellFrame screen={SCREEN} crumbs={[WS_CRUMB, { label: LABEL }]}>
      <Body />
    </ShellFrame>
  );
}
