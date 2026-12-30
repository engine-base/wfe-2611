// グレー表示の直し（v1.0.7・DEV-13）の下絵の状態の並び。正の欄（11_tickets/K-1960.md・K-1961.md の mock:）が指す状態の id と、作る前に見てもらう案（K-1962・K-1963）と、「AI との連携」の下絵（K-1948）。
//   部品先行（design-system.md §8）：本番の部品（features/F3/connect-pc の UsageMeters・features/F7/calendar の CalendarGrid・DayDialog・components/k の Dialog）に
//   見本の値を渡すだけ（口は呼ばない）。描き手は render.tsx。
//   状態の並びは機械が読む（scripts/ci/canvas_field_gate.py）：{ id, screen, label, ticket } の順と引用符を崩さない。

export interface MockEntry {
  id: string;
  screen:
    | "tickets"
    | "approvals"
    | "bridge-setup"
    | "members"
    | "member-detail"
    | "audit"
    | "company-settings"
    | "clone-chat"
    | "knowledge"
    | "account"
    | "requests"
    | "onboard-interview"
    | "onboard-draft";
  label: string;
  /** この状態を本物にする葉 */
  ticket: string;
}

// prettier-ignore
export const MOCKS: readonly MockEntry[] = [
  { id: "v107-gray-usage", screen: "bridge-setup", label: "PC と使った量：5 時間の枠に「いま 32% ・ 14:10 にまた満ちる」と長さ 32% の帯・週の枠に「いま 41% ・ 12/10 09:00 にまた満ちる」と長さ 41% の帯", ticket: "K-1960" },
  { id: "v107-gray-usage-over", screen: "bridge-setup", label: "PC と使った量：枠を超えた 120%（字は 120%・帯は端まで）", ticket: "K-1960" },
  { id: "v107-gray-day-create", screen: "tickets", label: "カレンダーの日の小窓：下の「この日が期限のチケットを作る」が押せる（押すと題名と期限の入った作る面が開く）", ticket: "K-1961" },
  { id: "v107-gray-calendar-week", screen: "tickets", label: "案：カレンダーの「週」。同じ格子の 1 行で、その日の全部を縦に並べる（「ほか N 件」を出さない）。前後は週ごとに移る", ticket: "K-1962" },
  { id: "v107-gray-member-usage", screen: "members", label: "案：メンバーの「詳しく」。その人の使った量を小窓で出す（自分の設定と同じ箱・読むだけ）", ticket: "K-1963" },
  { id: "v107-ai-link", screen: "bridge-setup", label: "AI との連携：Claude は「連携済み」・ChatGPT は「まだ連携していません」と「ChatGPT と連携する」", ticket: "K-1948" },
  { id: "v107-ai-link-waiting", screen: "bridge-setup", label: "AI との連携：ChatGPT が「連携の途中」（ブラウザでの許可を待つ・入口のリンク・「やめる」）", ticket: "K-1948" },
  { id: "v107-ai-link-done", screen: "bridge-setup", label: "AI との連携：Claude も ChatGPT も「連携済み」", ticket: "K-1948" },
  { id: "v107-ai-link-no-pc", screen: "bridge-setup", label: "AI との連携：PC をつないでいない（「Claude と連携する」は押せない形・下に理由。「ChatGPT と連携する」は PC が無くても押せる）", ticket: "K-1948" },
  { id: "v107-ai-link-unlink", screen: "bridge-setup", label: "AI との連携：本番の頁の形（連携済みの ChatGPT の行に「連携を外す」・Claude の行には出さない）", ticket: "K-1953" },
  { id: "v107-ai-link-soon", screen: "bridge-setup", label: "AI との連携：この環境でまだ使えない ChatGPT は「準備中」と訳（押す所は出さない）", ticket: "K-2041" },
  { id: "v107-run-log-filter", screen: "tickets", label: "実行の記録の小窓：絞り込みの札「すべて 4・通った・落ちた」が押せる（押すと並びをその場で絞る・口は呼ばない）", ticket: "K-1955" },
  { id: "v107-due-soon", screen: "tickets", label: "一覧の期限のセルの印：期限間近（今日まで・あと 1 日・あと 2 日）は普通の印で出る。3 日より先・終わった物・期限切れ（炎）には出ない", ticket: "K-1956" },
  { id: "v107-pc-settings", screen: "bridge-setup", label: "PC と使った量：2 台のうち 1 台に札「いつも使う」（「…」から選ぶ・外す）・「80% を超えたら知らせる」の切り替えと割合が選べる", ticket: "K-1959" },
  { id: "v107-overview-amounts", screen: "tickets", label: "概要の右の列：残りの量（実績の線・予定の点線・「予定より 4h 遅れ」）と分類ごと（選択肢ごとの帯と「9 / 12」）", ticket: "K-1958" },
  { id: "v107-overview-amounts-none", screen: "tickets", label: "概要の右の列：元の値が無いとき（残りの量・分類ごとに、何を入れると出るかの 1 行）", ticket: "K-1958" },
  { id: "v107-log-ops", screen: "audit", label: "記録：札「運営がしたこと」で絞った形（「佐藤（Kaname の運営） が ワークスペースの中を見た」・理由・人の丸は付けない）", ticket: "K-1964" },
  { id: "v107-list-side", screen: "tickets", label: "一覧の右の列：「いつでもできること」の 3 つと「すべて」「分身の部屋へ」が、今ある画面へのリンク", ticket: "K-1968" },
  { id: "v107-signals", screen: "company-settings", label: "設定：区画「期限と詰まりの印」（期限間近 2 日・保留が続いて詰まり 7 日・返事が無くて詰まり 3 日を選び直せる）", ticket: "K-1957" },
  { id: "v107-stuck", screen: "tickets", label: "「詰まっています」の印（手で上げた理由・保留が 7 日・渡しの返事が 3 日無い）と、上げるボタン → 理由の小窓", ticket: "K-1965" },
  { id: "v107-due-time", screen: "tickets", label: "期限を変える小窓：時刻も選べる（空なら時刻なし・理由は今までどおり必須）", ticket: "K-1966" },
  { id: "v107-follow", screen: "tickets", label: "ガントで期限を動かす確かめ：あとに続くチケットと動いた後の日付が並び、一緒に動かすかを選べる", ticket: "K-1967" },
  { id: "v107-ai-ask", screen: "tickets", label: "決定にする小窓：「AI に一文にまとめてもらう」と「本文と食い違う所を AI に聞く」が押せる（押すと自分の AI との会話に頼む文が入る）", ticket: "K-1969" },
  { id: "v107-rest-list-now", screen: "tickets", label: "今の一覧：行の左の四角が押せない", ticket: "K-2040" },
  { id: "v107-rest-pick", screen: "tickets", label: "一覧の行の左の四角で選ぶと、表の下に「2 件を選んでいます・担当者を変える・期限を変える・親チケットを変える・選ぶのをやめる」", ticket: "K-2055" },
  { id: "v107-rest-cond-now", screen: "tickets", label: "今の条件を組む箱：「＋ まとまり」が押せない", ticket: "K-2040" },
  { id: "v107-rest-cond", screen: "tickets", label: "条件を組む箱：「担当者が鈴木 かつ（状態が作業中 または 期限が今週）」のまとまり・つなぎ方を替える・まとまりごと外す", ticket: "K-2055" },
  { id: "v107-rest-calendar-now", screen: "tickets", label: "今のカレンダー：期限の日だけに置く・「週」は押せない", ticket: "K-2040" },
  { id: "v107-rest-calendar-span", screen: "tickets", label: "カレンダーの「開始日〜期限」：開始日から期限までを 1 本の帯でつなぐ・週をまたぐ帯は次の週の頭から続く", ticket: "K-2040" },
  { id: "v107-week-span", screen: "tickets", label: "カレンダーの「週」と「開始日〜期限」：1 週間だけを省かずに帯で出す・期限の時刻は頭に付く", ticket: "K-2056" },
  { id: "v107-rest-gantt-now", screen: "tickets", label: "今のガント：まとめ方は「親子」だけ", ticket: "K-2040" },
  { id: "v107-rest-gantt-owner", screen: "tickets", label: "ガントのまとめ方「担当者」：見出しの行に名前と件数・下にその人のチケット", ticket: "K-2040" },
  { id: "v107-rest-gantt-milestone", screen: "tickets", label: "ガントのまとめ方「マイルストーン」：無い物は最後の「マイルストーンなし」", ticket: "K-2040" },
  { id: "v107-rest-member-now", screen: "member-detail", label: "今のメンバーの 1 人の画面：分身の区画の「詳しく」が押せない", ticket: "K-2040" },
  { id: "v107-rest-member", screen: "member-detail", label: "メンバーの 1 人の画面：「使った量」の「詳しく」が押せる（押すと小窓・K-1963 と同じ箱）", ticket: "K-2040" },
  { id: "v107-rest-conv-now", screen: "clone-chat", label: "今の会話の一覧：「星をつけた会話」「会話を探す」が押せない", ticket: "K-2040" },
  { id: "v107-rest-conv-star", screen: "clone-chat", label: "会話の行の右の星を押すと付く・「星をつけた会話」で星の付いた物だけになる", ticket: "K-2040" },
  { id: "v107-rest-conv-star-only", screen: "clone-chat", label: "「星をつけた会話」を押した形：星の付いた会話だけ", ticket: "K-2040" },
  { id: "v107-rest-conv-find", screen: "clone-chat", label: "「会話を探す」を押した形：「見積」に当たる会話だけ・当たった所を目立たせる", ticket: "K-2040" },
  { id: "v107-talk-room", screen: "clone-chat", label: "AI と会話する欄：AI と話す（/ai/talk）：1 つの欄を入れた形。書いて Enter で送ると見本の返事が返る", ticket: "K-2052" },
  { id: "v107-talk-thread", screen: "clone-chat", label: "AI と会話する欄：スレッド（/ai/thread）：1 つの欄を入れた形", ticket: "K-2052" },
  { id: "v107-talk-ticket", screen: "tickets", label: "AI と会話する欄：チケットの詳細の右：1 つの欄を入れた形（見ている物の 1 行つき・狭いので働きは「＋」の中）", ticket: "K-2052" },
  { id: "v107-talk-create", screen: "tickets", label: "AI と会話する欄：チケットを作る画面の右：1 つの欄を入れた形", ticket: "K-2052" },
  { id: "v107-talk-interview", screen: "onboard-interview", label: "AI と会話する欄：はじめの設定「自分のAIと話す」：1 つの欄を入れた形（資料・声・許可・モデル・@ が使える）", ticket: "K-2052" },
  { id: "v107-talk-draft", screen: "onboard-draft", label: "AI と会話する欄：はじめの設定「たたき台を確かめる」：1 つの欄を入れた形", ticket: "K-2052" },
  { id: "v107-talk-empty", screen: "clone-chat", label: "AI と会話する欄：まだ 0 件：始めの案内と、押すと送られる例", ticket: "K-2052" },
  { id: "v107-talk-tools", screen: "clone-chat", label: "AI と会話する欄：道具を使っている途中：積み石の印・手順・かかった時間・止めるボタン", ticket: "K-2052" },
  { id: "v107-talk-writing", screen: "clone-chat", label: "AI と会話する欄：返事を書いている途中：字が少しずつ出る・止められる", ticket: "K-2052" },
  { id: "v107-talk-ask", screen: "onboard-interview", label: "AI と会話する欄：許可を聞く：今回だけ許可・いつも許可・許可しない", ticket: "K-2052" },
  { id: "v107-talk-files", screen: "onboard-interview", label: "AI と会話する欄：資料を 7 個置いた：5 個だけ付き、付けていない数が出る", ticket: "K-2052" },
  { id: "v107-talk-no-pc", screen: "tickets", label: "AI と会話する欄：PC がまだつながっていない：書く欄は閉じ、つなぐ所へのボタンが出る", ticket: "K-2052" },
  { id: "v107-dock-list", screen: "tickets", label: "どこでも開ける AI：チケットの一覧で開いた形。サブヘッダーの右端のボタンで開き、画面を移っても同じ会話が続く", ticket: "K-2061" },
  { id: "v107-dock-closed", screen: "tickets", label: "どこでも開ける AI：閉じた形。サブヘッダーの右端に「高本のAI」が在る", ticket: "K-2061" },
  { id: "v107-dock-ticket", screen: "tickets", label: "どこでも開ける AI：チケットの詳細。右は 1 つだけで「高本のAI」と「やり取り」を切り替える", ticket: "K-2061" },
  { id: "v107-dock-create", screen: "tickets", label: "どこでも開ける AI：チケットを作る画面。枠の中に置いていた会話の欄を右のパネルに移した形", ticket: "K-2061" },
  { id: "v107-dock-knowledge", screen: "knowledge", label: "どこでも開ける AI：ナレッジを読みながら開いた形", ticket: "K-2061" },
  { id: "v107-dock-settings", screen: "company-settings", label: "どこでも開ける AI：設定を触りながら開いた形", ticket: "K-2061" },
  { id: "v107-dock-me", screen: "account", label: "どこでも開ける AI：自分の設定。無かったサブヘッダーを足し、ボタンを同じ所に置いた形", ticket: "K-2061" },
  { id: "v107-dock-requests", screen: "requests", label: "どこでも開ける AI：届いた依頼。無かったサブヘッダーを足した形", ticket: "K-2061" },
  { id: "v107-dock-talk", screen: "clone-chat", label: "どこでも開ける AI：「話す」の画面。本文が会話なのでパネルは出さず、ボタンは書く欄へ移る", ticket: "K-2061" },
  { id: "v107-dock-no-pc", screen: "tickets", label: "どこでも開ける AI：PC がまだつながっていない時", ticket: "K-2061" },
  { id: "v107-files-empty", screen: "tickets", label: "ファイルを付ける：まだ付けていない：作る画面の枠と、やり取りのクリップ。どちらも押せる", ticket: "K-2066" },
  { id: "v107-files-up", screen: "tickets", label: "ファイルを付ける：上げている途中：割合と「上げるのをやめる」", ticket: "K-2066" },
  { id: "v107-files-failed", screen: "tickets", label: "ファイルを付ける：上げられなかった：訳と「もう一度上げる」「外す」", ticket: "K-2066" },
  { id: "v107-files-over", screen: "tickets", label: "ファイルを付ける：上限を超えた：大きさ・種類・数・会社の合計のどれで付けられなかったかを 1 行ずつ", ticket: "K-2066" },
  { id: "v107-files-on", screen: "tickets", label: "ファイルを付ける：付いた後：本文の下と、やり取りの書き込みの下。押すと開く・本文の物は外せる", ticket: "K-2066" },
  { id: "v107-files-guest", screen: "tickets", label: "ファイルを付ける：ゲスト：見せてもらった書き込みに付いた物だけが出て、押すと開く", ticket: "K-2066" },
  { id: "v107-files-read", screen: "tickets", label: "ファイルを付ける：閲覧だけの人：開けるが、外すボタンは出ない", ticket: "K-2066" },
  { id: "v107-upper", screen: "approvals", label: "上位の承認：承認待ちに「上位の承認」が並ぶ。行の「認める」「差し戻す」か、「中身を見る」でチケットの帯へ移って決める", ticket: "K-2070" },
  { id: "v107-upper-empty", screen: "approvals", label: "上位の承認：札「上位の承認」に 1 件も無い", ticket: "K-2070" },
  { id: "v107-upper-failed", screen: "approvals", label: "上位の承認：承認待ちを読み込めなかった（「もう一度」で読み直す）", ticket: "K-2070" },
  { id: "v107-upper-wait", screen: "approvals", label: "上位の承認：承認待ちを読み込んでいる", ticket: "K-2070" },
  { id: "v107-upper-denied", screen: "approvals", label: "上位の承認：決められない人（担当者）が見たチケット。誰の承認を待っているかだけが出る", ticket: "K-2070" },
  { id: "v107-asked", screen: "approvals", label: "判断を仰がれた：AI の問いが承認待ちに並ぶ。「答える」で選ぶか自分の言葉で答えると、AI の続きが動く", ticket: "K-2070" },
  { id: "v107-asked-empty", screen: "approvals", label: "判断を仰がれた：札「判断を仰がれた」に 1 件も無い", ticket: "K-2070" },
  { id: "v107-asked-failed", screen: "approvals", label: "判断を仰がれた：承認待ちを読み込めなかった（「もう一度」で読み直す）", ticket: "K-2070" },
  { id: "v107-asked-wait", screen: "approvals", label: "判断を仰がれた：承認待ちを読み込んでいる", ticket: "K-2070" },
  { id: "v107-asked-denied", screen: "approvals", label: "判断を仰がれた：聞かれていない人が見たチケット。誰の答えを待っているかだけが出る", ticket: "K-2070" },
  { id: "v107-data", screen: "tickets", label: "成果物の「データを見る」：押すと項目と値の小窓が開く。版を選び直すと値が替わり、変わった値には前の値が付く", ticket: "K-2070" },
  { id: "v107-data-empty", screen: "tickets", label: "成果物の「データを見る」：文章だけの成果物で、項目に分かれたデータが無い", ticket: "K-2070" },
  { id: "v107-data-failed", screen: "tickets", label: "成果物の「データを見る」：データを読み込めなかった（「もう一度」で読み直す）", ticket: "K-2070" },
  { id: "v107-data-wait", screen: "tickets", label: "成果物の「データを見る」：データを読み込んでいる", ticket: "K-2070" },
  { id: "v107-data-denied", screen: "tickets", label: "成果物の「データを見る」：見る権限の無い人", ticket: "K-2070" },
  { id: "v107-words", screen: "tickets", label: "ことばで探す：「条件にする」で条件の行に案が入り、直してから「この条件で見る」で一覧に当てる", ticket: "K-2070" },
  { id: "v107-words-empty", screen: "tickets", label: "ことばで探す：条件にできることばが見つからなかった", ticket: "K-2070" },
  { id: "v107-words-failed", screen: "tickets", label: "ことばで探す：AI から答えが返らなかった", ticket: "K-2070" },
  { id: "v107-words-wait", screen: "tickets", label: "ことばで探す：ことばから条件を組んでいる途中（「やめる」で止まる）", ticket: "K-2070" },
  { id: "v107-words-denied", screen: "tickets", label: "ことばで探す：AI に頼めない人。ことばの箱を出さず、手で条件を組む", ticket: "K-2070" },
];
