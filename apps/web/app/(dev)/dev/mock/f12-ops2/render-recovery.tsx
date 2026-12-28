"use client";
// 2 段階認証で入れなくなった人の問い合わせ（K-2045）の下絵：本体と同じ InboxPage・RecoveryPanel に見本の値を渡す（口は呼ばない）
import type { ReactNode } from "react";
import type { TwoFactorHelp } from "@/features/F12/ops2/recovery-shape";
import { InboxPage, type InboxThread } from "@/features/F12/ops2/views-inbox";
import {
  EMPTY_DRAFT,
  RecoveryPanel,
  RecoverySettingsDialog,
  type RecoveryDraft,
} from "@/features/F12/ops2/views-recovery";

const ADMIN = { id: "a1", kind: "admin", name: "湊 一郎", email: "ichiro@example.com" } as const;
const BEFORE: TwoFactorHelp = {
  state: "open",
  requested_at: "2026-12-28T00:40:00Z",
  person: { name: "湊 さくら", email: "sakura@example.com", workspaces: ["合同会社ミナト企画"] },
  can_reset: true,
  can_settings: true,
  code: { required: true, state: "none", sent_at: null, checked_at: null, tries_left: 5 },
  contact: { required: true, candidates: [ADMIN], done: null },
  ready: false,
  closed: null,
};
const READY: TwoFactorHelp = {
  ...BEFORE,
  code: {
    required: true,
    state: "ok",
    sent_at: "2026-12-28T00:52:00Z",
    checked_at: "2026-12-28T01:10:00Z",
    tries_left: 5,
  },
  contact: {
    required: true,
    candidates: [ADMIN],
    done: {
      kind: "admin",
      name: ADMIN.name,
      method: "phone",
      note: "登録の電話にかけ、本人の頼みで、スマホの機種変更が理由だと確かめた",
      at: "2026-12-28T01:18:00Z",
      by_name: "高本",
    },
  },
  ready: true,
};
const REASON = "機種変更で認証アプリが使えず、リカバリーコードも無いため";
const DONE: TwoFactorHelp = {
  ...READY,
  state: "reset",
  closed: { at: "2026-12-28T01:22:00Z", by_name: "高本", reason: REASON },
};
const REFUSED: TwoFactorHelp = {
  ...BEFORE,
  state: "refused",
  code: { ...BEFORE.code, state: "locked", sent_at: "2026-12-28T00:52:00Z", tries_left: 0 },
  closed: {
    at: "2026-12-28T02:05:00Z",
    by_name: "高本",
    reason: "番号が合わず、会社の管理者も本人の頼みではないと答えたため",
  },
};

const threadOf = (help: TwoFactorHelp, draft: RecoveryDraft): InboxThread => ({
  title: "2 段階認証で入れなくなった",
  sub: "湊 さくら ・ 合同会社ミナト企画 ・ 12/28 09:40",
  owner: "高本（自分）",
  holder: "me",
  messages: [
    {
      head: "湊 さくら ・ 09:40",
      body: "スマホを機種変更して、認証アプリが開けなくなりました。コードを書いた紙も見つかりません",
      memo: false,
    },
  ],
  context: null,
  reply: "",
  recovery: <RecoveryPanel help={help} draft={draft} />,
  unreadable: help.state === "open",
});

export function recoveryMock(id: string): ReactNode {
  switch (id) {
    case "oq-2fa-ready":
      return <InboxPage open sample={threadOf(READY, { ...EMPTY_DRAFT, reason: REASON })} />;
    case "oq-2fa-done":
      return <InboxPage open sample={threadOf(DONE, EMPTY_DRAFT)} />;
    case "oq-2fa-refused":
      return <InboxPage open sample={threadOf(REFUSED, EMPTY_DRAFT)} />;
    case "oq-2fa-settings":
      return (
        <>
          <InboxPage open sample={threadOf(BEFORE, EMPTY_DRAFT)} />
          <RecoverySettingsDialog value={{ code_required: true, contact_required: true }} />
        </>
      );
    default:
      return <InboxPage open sample={threadOf(BEFORE, EMPTY_DRAFT)} />;
  }
}
