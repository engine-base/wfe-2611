// K-2045 問い合わせを受け付けたメールの文面（関門 C6 の送出の口に渡す）。宛先は本人の登録のメールだけ。
//   書いた文・待ちの印・IP・コードは入れない（TP-MAIL-03）
export interface HelpMail {
  subject: string;
  text: string;
}

export function helpReceivedMail(opsEmail: string): HelpMail {
  return {
    subject: "Kaname：2 段階認証の問い合わせを受け付けました",
    text: [
      "ログインの画面から「2 段階認証で入れなくなった」という問い合わせを受け付けました。",
      "",
      "このあと運営が、このメールと会社の管理者に、あなた本人かを確かめます。確かめられたら 2 段階認証を外し、メールでお知らせします。",
      "",
      `心当たりが無いときは、だれかがあなたのパスワードを知っているおそれがあります。すぐにパスワードを変え、運営（${opsEmail}）に知らせてください。`,
    ].join("\n"),
  };
}
