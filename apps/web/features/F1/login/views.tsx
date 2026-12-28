"use client";
// ログインの画面の見た目（段 2・K-74 の孫・枝 c/段2）。部品先行のモック（/dev/mock/f1）と本番の画面が同じこの部品を使う。
//   動き（口・押した後）は持たない：値と押したときの関数を呼ぶ側（本番は login-form、モックは決めた値）が渡す。
//   キャンバス AuthLogin・Auth2FA・AuthRecover・AuthAddPasskey。キャンバスに無い状態（ロック・止め・帯・別のアカウント・パスキーで入れない）は
//   同じ部品で足した（07_functional/段2-F1/機能分解.md の 2 章）
import Link from "next/link";
import { useRef, type ReactNode, type RefObject } from "react";
import { Fingerprint, KeyRound, LifeBuoy } from "lucide-react";
import { Button, PasswordField, TextArea, TextField } from "@/components/k";
import { AuthIcon, ChoiceCard, NoteBox, ResultBox, StatusStrip, type ServiceIncident } from "@/components/k/auth-parts";
import { AuthFrame, HELP_HREF } from "../sign-up/frame";
import { CodeBoxes } from "./code-boxes";
import "./login.css";
import "./views.css";

/** いまの様子の帯を入口の枠の上に横いっぱいで置く（帯が無ければ入口の枠だけ） */
export function AuthPage({ status = [], children }: { status?: readonly ServiceIncident[]; children: ReactNode }) {
  if (status.length === 0) return <AuthFrame>{children}</AuthFrame>;
  return (
    <div className="k-auth-status-page">
      <StatusStrip items={status} />
      <AuthFrame>{children}</AuthFrame>
    </div>
  );
}

/** 値を受ける口：変わったときの関数があれば呼ぶ側が値を持つ（本番）、無ければ決めた値を最初に入れるだけ（モック） */
const valueOf = (value: string | undefined, onChange: ((v: string) => void) | undefined) =>
  onChange
    ? { value: value ?? "", onChange: (e: { target: { value: string } }) => onChange(e.target.value) }
    : { defaultValue: value };

function Alert({ msg }: { msg: string | null | undefined }) {
  return msg ? (
    <p role="alert" className="k-login-alert">
      {msg}
    </p>
  ) : null;
}

export interface LoginMainProps {
  email?: string;
  password?: string;
  /** 口の文（違う・ロック・送りすぎ）。止められたは LoginBlocked */
  msg?: string | null;
  /** パスキーで入れなかった（本人がやめた・時間切れ・この端末に無い） */
  passkeyFailed?: boolean;
  /** このブラウザはパスキーを使えない：出すがグレー（D-145.9）と一言 */
  passkeyUnsupported?: boolean;
  /** ロック中・送りすぎ：次へを押せない */
  locked?: boolean;
  busy?: boolean;
  status?: readonly ServiceIncident[];
  /** 別のアカウントでログイン中（`/login?next=…` を開いた） */
  signedInAs?: string | null;
  onPasskey?: () => void;
  onSubmit?: () => void;
  onRecover?: () => void;
  /** 欄が変わったとき（本番が値を持つ）。無ければ email・password は最初の値だけ（モック） */
  onEmailChange?: (v: string) => void;
  onPasswordChange?: (v: string) => void;
  /** 「パスワードを忘れた」を押したとき（移る前に呼ぶ） */
  onForgot?: () => void;
  /** パスキーの手順の途中：回る印で押せない（二度押しで問いを 2 回出さない） */
  passkeyBusy?: boolean;
}

/** ログイン（通常・失敗・ロック・パスキーで入れない・パスキーを使えない・別のアカウント） */
export function LoginMain(p: LoginMainProps) {
  return (
    <AuthPage status={p.status}>
      <form
        className="k-auth-form"
        data-auth="login"
        data-state={p.msg ? "e" : "n"}
        noValidate
        onSubmit={(e) => {
          e.preventDefault();
          p.onSubmit?.();
        }}
      >
        <h1>ログイン</h1>
        {p.signedInAs ? (
          <NoteBox>
            いまは <b>{p.signedInAs}</b> でログイン中です。別のアカウントで入ると、今のログインは閉じます
          </NoteBox>
        ) : null}
        {/* 使えないと分かったら別の要素にする（押せる形から薄く変わる途中を見せない・次への key と同じ） */}
        <Button
          key={p.passkeyUnsupported ? "pk-unsupported" : "pk"}
          type="button"
          size="lg"
          data-act="passkey"
          icon={<Fingerprint size={18} />}
          loading={p.passkeyBusy}
          disabled={p.passkeyUnsupported}
          aria-disabled={p.passkeyUnsupported || undefined}
          onClick={p.onPasskey}
        >
          パスキーで入る
        </Button>
        <p className="k-auth-note k-login-pk-note">
          {p.passkeyUnsupported ? (
            "このブラウザはパスキーに対応していません。メールとパスワードで入ってください"
          ) : (
            <>
              指・顔・PC のロックで入る。いちばん安全で速い ・ この PC にパスキーが無いときは{" "}
              <button type="button" className="k-login-textbtn k-login-inline" onClick={p.onPasskey}>
                スマホで QR を読み取る
              </button>
            </>
          )}
        </p>
        {p.passkeyFailed ? (
          <p role="alert" className="k-login-alert">
            パスキーで入れませんでした。もう一度か、メールとパスワードで入ってください
          </p>
        ) : null}
        <div className="k-login-sep">
          <span aria-hidden="true" className="k-login-sep-line" />
          <span>またはメールとパスワード</span>
          <span aria-hidden="true" className="k-login-sep-line" />
        </div>
        <div className="k-login-bare">
          <TextField
            size="lg"
            label="メールアドレス"
            name="email"
            aria-label="メールアドレス"
            type="text"
            inputMode="email"
            autoComplete="email"
            placeholder="メール"
            {...valueOf(p.email, p.onEmailChange)}
            aria-invalid={p.msg ? true : undefined}
          />
          <PasswordField
            size="lg"
            label="パスワード"
            name="password"
            aria-label="パスワード"
            autoComplete="current-password"
            placeholder="パスワード"
            {...valueOf(p.password, p.onPasswordChange)}
            aria-invalid={p.msg ? true : undefined}
          />
        </div>
        <Alert msg={p.msg} />
        {/* 押せない間は別の要素にする（押せる形から薄く変わる途中を見せず、すぐ押せない形で出す） */}
        <Button
          key={p.locked ? "locked" : "open"}
          type="submit"
          size="lg"
          variant="outlined"
          loading={p.busy}
          disabled={p.locked}
        >
          次へ
        </Button>
        <div className="k-login-links">
          <Link href="/password-reset" onClick={p.onForgot}>
            パスワードを忘れた
          </Link>
          <button type="button" className="k-login-textbtn" onClick={p.onRecover}>
            端末をなくした
          </button>
        </div>
        <p className="k-auth-alt">
          はじめての方は <Link href="/signup">アカウントを作る</Link>
        </p>
      </form>
    </AuthPage>
  );
}

export interface LoginCodeProps {
  /** 6 つの枠に入っている数字（モックは途中まで） */
  code?: readonly string[];
  backup?: boolean;
  backupValue?: string;
  msg?: string | null;
  /** 6 けたを 5 回違えた・待ちの印が切れた：入るを押せない */
  stopped?: boolean;
  busy?: boolean;
  onCode?: (next: string[]) => void;
  onToggleBackup?: () => void;
  onRestart?: () => void;
  /** リカバリーコードも無い（運営に問い合わせる・K-2045）。渡さなければ出さない（待ちの印が切れた後は問い合わせられない） */
  onNoCode?: (() => void) | undefined;
  /** リカバリーコードの欄が変わったとき（本番が値を持つ）。無ければ backupValue は最初の値だけ（モック） */
  onBackupChange?: (v: string) => void;
  /** 「入る」を押したとき・Enter */
  onSubmit?: () => void;
  /** 6 つの枠（呼ぶ側が 1 つめへ戻すとき）。無ければ部品が持つ */
  inputs?: RefObject<(HTMLInputElement | null)[]>;
}

/** 確認のコード（6 けた・リカバリーコード・止め・待ちの印が切れた） */
export function LoginCode(p: LoginCodeProps) {
  const own = useRef<(HTMLInputElement | null)[]>([]);
  const inputs = p.inputs ?? own;
  return (
    <AuthFrame>
      <form
        className="k-auth-form"
        data-auth="login"
        data-state="m"
        noValidate
        onSubmit={(e) => {
          e.preventDefault();
          p.onSubmit?.();
        }}
      >
        {p.backup ? (
          <>
            <h1>リカバリーコードで入る</h1>
            <p className="k-auth-lead" data-kind="body">
              2 段階認証を付けたときに保管したリカバリーコードの 1 つを入れてください。1 つ使うと消える
            </p>
            <TextField
              size="lg"
              label="リカバリーコード"
              name="backup_code"
              aria-label="リカバリーコード"
              autoComplete="off"
              placeholder="例：7KQM-2XPA"
              {...valueOf(p.backupValue, p.onBackupChange)}
            />
          </>
        ) : (
          <>
            <h1>確認のコード</h1>
            <p className="k-auth-lead" data-kind="body">
              2 段階認証を付けているので、認証アプリ（Google Authenticator・1Password など）に出ている 6
              けたの数字を入れてください
            </p>
            <CodeBoxes
              code={p.code ?? ["", "", "", "", "", ""]}
              onCode={p.onCode ?? (() => undefined)}
              inputs={inputs}
            />
            <p className="k-auth-note">数字は 30 秒ごとに変わる ・ 6 つそろうと自動で進む</p>
          </>
        )}
        <Alert msg={p.msg} />
        {p.stopped && p.onRestart ? (
          <Button key="restart" type="button" size="lg" variant="outlined" onClick={p.onRestart}>
            最初からログインし直す
          </Button>
        ) : (
          <Button key={p.stopped ? "stopped" : "enter"} type="submit" size="lg" loading={p.busy} disabled={p.stopped}>
            入る
          </Button>
        )}
        <div className="k-auth-alt k-login-alt-col">
          <button type="button" className="k-login-textbtn" onClick={p.onToggleBackup}>
            {p.backup ? "認証アプリの 6 けたで入る" : "リカバリーコードで入る"}
          </button>
          {p.backup && p.onNoCode ? (
            <button type="button" className="k-login-textbtn" onClick={p.onNoCode}>
              リカバリーコードも無い
            </button>
          ) : null}
          <span className="k-login-muted">この画面は 2 段階認証を付けている人だけに出る</span>
        </div>
      </form>
    </AuthFrame>
  );
}

/** 端末をなくしたとき（ログインの画面から・パスワードの前。キャンバス AuthRecover）。
 *  運営に問い合わせられるのはパスワードを通った後だけなので、ここでは道の順を見せて、ログインの画面へ戻す（K-2045） */
export function LoginRecover({ onBack, onBackup }: { onBack?: () => void; onBackup?: () => void }) {
  return (
    <AuthFrame>
      <div className="k-auth-form" data-auth="recover">
        <button type="button" className="k-login-textbtn k-login-back" onClick={onBack}>
          ← ログインに戻る
        </button>
        <h1 className="k-login-h-left">端末をなくしたとき</h1>
        <p className="k-auth-lead k-login-left" data-kind="body">
          認証アプリが使えないときは、メールとパスワードを入れた後の画面から入れます。SMS
          では入れません（乗っ取りに弱いため）。
        </p>
        <ChoiceCard
          icon={<KeyRound size={16} />}
          title="リカバリーコードで入る"
          desc="2 段階認証を付けたときに保存した 10 個のコードのうち 1 つを入れる。1 つは 1 回だけ使える"
          onPick={onBackup}
        />
        <ChoiceCard
          icon={<LifeBuoy size={16} />}
          title="リカバリーコードも無いときは、運営に問い合わせる"
          desc="先にメールとパスワードを入れてください。次の画面の「リカバリーコードで入る」→「リカバリーコードも無い」から問い合わせられます"
          disabled
        />
        <NoteBox>
          入れたら、すぐに新しい認証アプリかパスキーを付け、なくした端末を「ログインと安全」から取り消してください。わからないときは{" "}
          <Link href={HELP_HREF}>困ったとき</Link>
        </NoteBox>
      </div>
    </AuthFrame>
  );
}

/** 問い合わせに書ける字の数（契約 requestRecoveryHelp の note と同じ） */
export const HELP_NOTE_MAX = 1000;

export interface LoginHelpProps {
  note?: string;
  onNote?: (v: string) => void;
  msg?: string | null;
  busy?: boolean;
  /** 送りすぎの間は押せない */
  locked?: boolean;
  onSubmit?: () => void;
  onBack?: () => void;
}

/** リカバリーコードも無い：運営への問い合わせ（K-2045）。パスワードを通った後の待ちの印で本人の口座に結ぶ */
export function LoginHelp(p: LoginHelpProps) {
  return (
    <AuthFrame>
      <form
        className="k-auth-form"
        data-auth="help"
        noValidate
        onSubmit={(e) => {
          e.preventDefault();
          p.onSubmit?.();
        }}
      >
        <button type="button" className="k-login-textbtn k-login-back" onClick={p.onBack}>
          ← リカバリーコードで入る
        </button>
        <h1 className="k-login-h-left">運営に問い合わせる</h1>
        <p className="k-auth-lead k-login-left" data-kind="body">
          運営が、登録のメールと会社の管理者にあなた本人かを確かめてから、2 段階認証を外します。
        </p>
        <TextArea
          label="困っていること（書かなくても送れます）"
          name="note"
          rows={4}
          maxLength={HELP_NOTE_MAX}
          placeholder="例：スマホを機種変更して、認証アプリが開けなくなった"
          description="パスワードやコードは書かないでください"
          {...(p.onNote
            ? { value: p.note ?? "", onChange: (e: { target: { value: string } }) => p.onNote?.(e.target.value) }
            : { defaultValue: p.note })}
        />
        <Alert msg={p.msg} />
        <Button
          key={p.locked ? "locked" : "open"}
          type="submit"
          size="lg"
          loading={p.busy}
          disabled={p.locked}
          data-act="ask-ops"
        >
          運営に問い合わせる
        </Button>
      </form>
    </AuthFrame>
  );
}

/** 運営への問い合わせを受け付けた（もう受け付けてある時も同じ文） */
export function LoginHelpSent({ onBack }: { onBack?: () => void }) {
  return (
    <AuthFrame>
      <div className="k-auth-form" data-auth="help-sent">
        <h1>問い合わせを受け付けました</h1>
        <ResultBox tone="ok">このあとの連絡は、登録のメールに届きます</ResultBox>
        <ol className="k-help-steps">
          <li>運営から、確かめの番号がメールで届きます。メールに書いてある宛先に、番号を返してください</li>
          <li>運営が、会社の管理者にもあなた本人かを確かめます</li>
          <li>
            2 段階認証を外したら、メールでお知らせします。メールとパスワードで入り、認証アプリを付け直してください
          </li>
        </ol>
        <Button type="button" size="lg" variant="outlined" onClick={onBack}>
          ログインの画面に戻る
        </Button>
      </div>
    </AuthFrame>
  );
}

/** スマホのパスキーで入った直後：この PC にもパスキーを付ける？（キャンバス AuthAddPasskey） */
export function LoginAdded({ onAdd, onSkip }: { onAdd?: () => void; onSkip?: () => void }) {
  return (
    <AuthFrame>
      <div className="k-auth-form" data-auth="added">
        <div className="k-login-center">
          <AuthIcon tone="solid">✓</AuthIcon>
        </div>
        <h1>入れました</h1>
        <p className="k-auth-lead" data-kind="body">
          この PC にもパスキーを付けると、次からはスマホを使わずに、この PC の指紋・顔・ロックだけで入れます
        </p>
        <Button type="button" size="lg" icon={<Fingerprint size={18} />} onClick={onAdd}>
          この PC にパスキーを付ける
        </Button>
        <Button type="button" size="lg" variant="outlined" onClick={onSkip}>
          今回はしない
        </Button>
        <p className="k-auth-note">
          人と共用の PC なら付けないでください ・ あとから 自分の設定 › ログインと安全 でも付けられる
        </p>
      </div>
    </AuthFrame>
  );
}

/** 止められた人・会社（パスワードが合ったときだけ出す・D-128.141 の文） */
export function LoginBlocked({ msg, onBack }: { msg: string; onBack?: () => void }) {
  return (
    <AuthFrame>
      <div className="k-auth-form" data-auth="blocked">
        <h1>ログインできません</h1>
        <ResultBox tone="bad">{msg}</ResultBox>
        <Button type="button" size="lg" variant="outlined" onClick={onBack}>
          ログインの画面に戻る
        </Button>
        <p className="k-auth-alt">
          わからないときは <Link href={HELP_HREF}>困ったとき</Link>
        </p>
      </div>
    </AuthFrame>
  );
}

/** 運営のログインの道（K-946） */
export const OPS_LOGIN_HREF = "/ops/login";

/** 運営の人がこの画面からパスキーで入ろうとした（K-1575）：中へ進めず、運営のログインへ案内する */
export function LoginOps({ onBack }: { onBack?: () => void }) {
  return (
    <AuthFrame>
      <div className="k-auth-form" data-auth="ops">
        <h1>ログインできません</h1>
        <ResultBox tone="bad">このパスキーは運営の場所の物です。運営のログインから入ってください</ResultBox>
        <a className="k-btn" data-variant="primary" data-size="lg" data-act="ops-login" href={OPS_LOGIN_HREF}>
          運営のログインへ
        </a>
        <Button type="button" size="lg" variant="outlined" onClick={onBack}>
          ログインの画面に戻る
        </Button>
      </div>
    </AuthFrame>
  );
}
