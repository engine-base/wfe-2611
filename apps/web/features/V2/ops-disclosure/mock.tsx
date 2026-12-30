import type { V2Screen } from "@/features/V2/types";
import {
  OPS_DISCLOSURE,
  OPS_DISCLOSURE_DPA_PENDING,
  OPS_DISCLOSURE_EMPTY,
  OPS_DISCLOSURE_MIN_EFFECTIVE,
  OPS_DISCLOSURE_NO_DIFF,
  OPS_DISCLOSURE_READONLY,
  OPS_DISCLOSURE_SUB_PENDING,
  dpaMockForm,
} from "./sample";
import { DPA_NOT_PDF } from "./disclosure-shape";
import { OpsDisclosureFlow } from "./flow";

export const SCREEN: V2Screen = {
  id: "ops-disclosure",
  frame: "ops",
  crumbs: [{ label: "開示資料" }],
  states: [
    {
      key: "default",
      label: "下書きの第 8 版が在り、出せる（公開中は第 7 版）・DPA の雛形・サブプロセッサ 6 社",
      render: () => <OpsDisclosureFlow key="OPS_DISCLOSURE" init={OPS_DISCLOSURE} today="12/27" />,
    },
    {
      key: "no-diff",
      label: "差分が無く、新しい版を出せない",
      render: () => <OpsDisclosureFlow key="OPS_DISCLOSURE_NO_DIFF" init={OPS_DISCLOSURE_NO_DIFF} today="12/27" />,
    },
    {
      key: "empty",
      label: "まだ版・雛形・サブプロセッサが無い",
      render: () => <OpsDisclosureFlow key="OPS_DISCLOSURE_EMPTY" init={OPS_DISCLOSURE_EMPTY} today="12/27" />,
    },
    {
      key: "publish-confirm",
      label: "新しい版を出す前の確かめの小窓（全社に出て取り消せない）",
      render: () => <OpsDisclosureFlow key="publish-confirm" init={OPS_DISCLOSURE} today="12/27" open="publish" />,
    },
    {
      key: "revert-confirm",
      label: "前の版に戻す前の確かめの小窓",
      render: () => <OpsDisclosureFlow key="revert-confirm" init={OPS_DISCLOSURE} today="12/27" open="revert" />,
    },
    {
      key: "sub-form",
      label: "サブプロセッサを足す小窓（会社・目的・所在・扱うデータ・有効になる日）",
      render: () => (
        <OpsDisclosureFlow
          key="sub-form"
          init={OPS_DISCLOSURE}
          today="12/27"
          open="sub"
          minEffective={OPS_DISCLOSURE_MIN_EFFECTIVE}
        />
      ),
    },
    {
      key: "sub-pending",
      label: "足したサブプロセッサが、まだ全社に知らされていない（未通知）",
      render: () => (
        <OpsDisclosureFlow
          key="sub-pending"
          init={OPS_DISCLOSURE_SUB_PENDING}
          today="12/27"
          minEffective={OPS_DISCLOSURE_MIN_EFFECTIVE}
        />
      ),
    },
    {
      key: "dpa-form",
      label: "DPA の雛形を置く小窓（PDF・法務が確かめた日・確かめた中身）",
      render: () => <OpsDisclosureFlow key="dpa-form" init={OPS_DISCLOSURE_EMPTY} today="12/27" open="dpa" />,
    },
    {
      key: "dpa-uploading",
      label: "DPA の雛形の PDF を上げている途中（やめると置かずに止まる）",
      render: () => (
        <OpsDisclosureFlow
          key="dpa-uploading"
          init={OPS_DISCLOSURE}
          today="12/27"
          open="dpa"
          dpaStart={{ form: dpaMockForm(), phase: "uploading" }}
        />
      ),
    },
    {
      key: "dpa-refused",
      label: "PDF でないファイルを断った",
      render: () => (
        <OpsDisclosureFlow
          key="dpa-refused"
          init={OPS_DISCLOSURE}
          today="12/27"
          open="dpa"
          dpaStart={{ form: { ...dpaMockForm(), file: null }, error: DPA_NOT_PDF }}
        />
      ),
    },
    {
      key: "dpa-pending",
      label: "DPA の雛形を置いた後で、まだ会社に出ていない",
      render: () => <OpsDisclosureFlow key="dpa-pending" init={OPS_DISCLOSURE_DPA_PENDING} today="12/27" />,
    },
    {
      key: "readonly",
      label: "「お知らせ」ができない運営の人（読むだけ・ボタンは押せない形）",
      render: () => <OpsDisclosureFlow key="readonly" init={OPS_DISCLOSURE_READONLY} today="12/27" />,
    },
  ],
};
