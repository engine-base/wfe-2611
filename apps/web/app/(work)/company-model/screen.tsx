"use client";
// 会社モデル /company-model（K-2020）：下絵 v2-company-model の部品 CompanyModelView に、口の値と「保存する」の動きを渡す入れ物。
//   読み込み中・見る権限が無い・読めないは共通の部品（PageLoading・NoAccess・ErrorState）。タブは画面の中の切り替えで、道に出さない（下絵のまま）
import { useEffect } from "react";
import { ErrorState, NoAccess, PageBody, PageHeader, PageLoading } from "@/components/k";
import { PAGE_ERROR } from "@/components/k/error-of";
import { ShellFrame } from "@/features/F4/create-ticket/shell-host";
import { CompanyModelView } from "@/features/V2/company-model/views";
import { getToken } from "@/lib/api/client";
import { SCREEN, useCompanyModel } from "./use-company-model";

const PATH = "/company-model";
const LABEL = "会社モデル";
const TITLE_ID = "company-model-title";

function Body() {
  const m = useCompanyModel();
  if (m.state === "loading") return <PageLoading title={LABEL} />;
  if (m.state === "failed")
    return m.code === PAGE_ERROR.forbidden ? (
      <NoAccess />
    ) : (
      // 頁の余白と題を持つ箱に入れる（入れないと、字が画面の左の端に付く・K-2039）
      <PageBody labelledBy={TITLE_ID}>
        <PageHeader id={TITLE_ID} title={LABEL} />
        <ErrorState code={m.code} />
      </PageBody>
    );
  return <CompanyModelView {...m.view} saving={m.saving} onSaveTemplate={() => m.save()} />;
}

export function CompanyModelScreen() {
  useEffect(() => {
    if (!getToken()) window.location.replace(`/login?next=${encodeURIComponent(PATH)}`);
  }, []);
  return (
    <ShellFrame screen={SCREEN} crumbs={[{ label: LABEL }]}>
      <Body />
    </ShellFrame>
  );
}
