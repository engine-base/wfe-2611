// K-2045 運営が本人を確かめて 2 段階認証を外すときのメールの文面（関門 C6 の送出の口に渡す）。
//   番号は本人の登録のメールの本文にだけ入れる。理由・確かめた事・リカバリーコード・鍵は入れない（TP-MAIL-03）
export interface RecoveryMail {
  subject: string;
  text: string;
}

export function codeMail(code: string, opsEmail: string): RecoveryMail {
  return {
    subject: "Kaname：本人確認の番号",
    text: [
      "2 段階認証で入れなくなったという問い合わせについて、あなた本人かを確かめる番号です。",
      "",
      `番号：${code}`,
      "",
      `この番号を、運営（${opsEmail}）へメールで返してください。24 時間で使えなくなります。`,
      "",
      `問い合わせた覚えが無いときは、番号をだれにも教えず、運営（${opsEmail}）に知らせてください。`,
    ].join("\n"),
  };
}

export function resetSelfMail(opsEmail: string): RecoveryMail {
  return {
    subject: "Kaname：2 段階認証を外しました",
    text: [
      "運営が本人を確かめ、あなたの 2 段階認証を外しました。全部のログインを切り、残っていたリカバリーコードも使えなくしました。",
      "",
      "メールとパスワードで入ってください。パスワードだけで入る人は、認証アプリかパスキーを付け直すまで先へ進めません。",
      "",
      `心当たりが無いときは、すぐにパスワードを変え、運営（${opsEmail}）に知らせてください。`,
    ].join("\n"),
  };
}

export function resetAdminMail(person: string, workspace: string, opsEmail: string): RecoveryMail {
  return {
    subject: `Kaname：${person} さんの 2 段階認証を外しました`,
    text: [
      `ワークスペース「${workspace}」の ${person} さんが 2 段階認証で入れなくなったため、運営が本人を確かめて 2 段階認証を外しました。`,
      "だれが・いつ・どう確かめたかは、ワークスペースの管理の「記録」で見られます。",
      "",
      `心当たりが無いときは、本人に確かめ、運営（${opsEmail}）に知らせてください。`,
    ].join("\n"),
  };
}

export function refusedMail(opsEmail: string): RecoveryMail {
  return {
    subject: "Kaname：2 段階認証は外しませんでした",
    text: [
      "2 段階認証で入れなくなったという問い合わせについて、あなた本人だと確かめられなかったので、2 段階認証は外していません。",
      "",
      "まだ入れないときは、ログインの画面からもう一度問い合わせてください。",
      `問い合わせた覚えが無いときは、すぐにパスワードを変え、運営（${opsEmail}）に知らせてください。`,
    ].join("\n"),
  };
}
