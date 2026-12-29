// 自分のAIとの会話は、どこで開いても同じ 1 本・同じ部品（D-103）。別の作りを赤にする。
//   コード（apps/web）：
//     C1 useAgent／agentSay を呼んでよいのは lib/agent.ts と components/ai/ だけ（画面は useAgentChat と AgentChat を使う）
//     C2 会話の画面が置いてよいのは AiTalk か、その入れ物（AgentChat・TalkBody・AiPanel・CreateChat）だけ（D-208）。
//        前の部品 <Conversation> はどこにも置けない。AiTalk の中の <TalkComposer>・<TalkThread> だけを抜き出して置けるのは components/k/talk/ だけ
//     C3 会話の書く欄（<textarea>・<TextArea>・contentEditable）を持ってよいのは components/k/talk/ だけ（D-208）。赤にする所：
//        ・components/ai/（例外は artifact.tsx の成果物の中身を直す欄 className="aedit" だけ・D-106.3。会話の書く欄ではない）
//        ・features/F5/room/（AI の会話の置き場。例外は create-talk.tsx の見本のチケットの欄 name="body"・"t7" だけ）
//        ・ほかの app／components／features／lib：AI の会話の口（TALK_MOUTH）を使うファイルの書く欄、名前が「AI に話す」等の書く欄、会話の書く欄の見た目の名前（BOX_CLASS）
//        1 行の欄（<input>）は、components/ai/ では asks.tsx（その他・一言）・list.tsx（探す・名前）・settings.tsx（知らせの切り替え）・artifact.tsx（成果物の名前）だけ
//     C4 @assistant-ui／@ag-ui を使わない（D-103.4）
//     C5 AppShell の panel に渡してよいのは false（会話モード）と、見本の画面の AssistantPanelView だけ（右パネルは共通の枠が出す）
//     C6 会話の見た目（components/ai/chat.css）はモックから生成したまま（06_mockup/export_web_css.py --check）
//     C7 入れ物（AgentChat・TalkBody・AiPanel・CreateChat）を作るファイルは、中に <AiTalk> を置く（D-208）
//   モック（06_mockup）：
//     M1 会話の入力欄（class="composer"）を組み立ててよいのは _composer.py だけ
//     M2 生成した画面の会話の入力欄は全部 data-part="composer"（_composer.chat_composer の印）を持つ
// 使い方: node scripts/ci/chat_one.mjs [--root <dir>]   （--root は検査の検査で使う）
import { readFileSync, readdirSync, statSync, existsSync } from "node:fs";
import { join, relative } from "node:path";
import { spawnSync } from "node:child_process";
import { pathToFileURL } from "node:url";

function* walk(dir, re) {
  if (!existsSync(dir)) return;
  for (const f of readdirSync(dir)) {
    if (["node_modules", ".next", ".next-prod", "dist", "test-results", "playwright-report", "pw-reports", "__pycache__"].includes(f)) continue;
    const p = join(dir, f);
    if (statSync(p).isDirectory()) yield* walk(p, re);
    else if (re.test(f)) yield p;
  }
}

/** 自分で書く欄。1 行の欄（input）は含めない */
const WRITE = /<textarea[\s/>]|<TextArea[\s/>]|\bcontentEditable\b|createElement\(\s*["']textarea["']/;
/** AI の会話の口：これを使うファイルは会話の画面なので、書く欄は AiTalk に任せる */
const TALK_MOUTH = /\b(useAgentChat|useAgentTalk|useTalk|useTicketTalk|useDraftTalk|openTalkStream)\s*\(|<(AiTalk|AgentChat)[\s/>]|import\s*\{[^}]*\b(TalkBody|AiPanel|CreateChat)\b[^}]*\}\s*from\s*["'][^"']*\/(talk|ticket-talk|create-talk)["']/;
/** 書く欄の名前が AI との会話の物（aria-label・placeholder・label） */
const TALK_NAME = /\b(?:aria-label|placeholder|label)=(?:"[^"]*|\{\s*[`"'][^`"']*)AI ?(?:に|と)(?:話す|話しかける|書く|聞く|答える|返す)/;
/** 会話の書く欄の見た目の名前。AiTalk の外でこの class を付けたら、形だけ写した別の欄 */
const BOX_CLASS = /className=(?:"|\{\s*[`"'])[^"'`]*(?<![\w-])(?:k-aitalk-(?:box|write|send)|k-room-composer|csend)(?![\w-])/;
/** 会話でない書く欄（名指し）：成果物の中身を直す欄（D-106.3）・作る画面の見本のチケットの欄（本文と、ひな形の項目） */
const NOT_TALK = {
  "components/ai/artifact.tsx": /<textarea\s[^>]*?className="aedit"/g,
  "features/F5/room/create-talk.tsx": /<TextArea\s+label=(?:"[^"]*"|\{<Label [^>]*\/>\})\s+name="(?:body|t\d+)"/g,
};
const AI_INPUT = ["asks", "list", "settings", "artifact"].map((n) => `components/ai/${n}.tsx`);
const SHELLS = /export (?:function|const) (AgentChat|TalkBody|AiPanel|CreateChat)\b/;
/** 注釈は見ない（説明の字に当たらないように）。文字の中の // は URL だけなので、行の頭か空白の後の // だけを外す */
const bare = (s) => s.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|\s)\/\/[^\n]*/g, "$1");

/** C2・C3・C7：会話の書く欄と会話の並びは components/k/talk の 1 つだけ（D-208） */
function talkBoxes(rel, src) {
  if (rel.startsWith("components/k/talk/")) return [];
  const s = bare(src);
  const bad = [];
  if (/<Conversation[\s/>]/.test(s)) bad.push(`C2 ${rel}: 前の会話の部品 <Conversation> を置いている（AiTalk か AgentChat 等の入れ物を置く）`);
  if (/from\s*["'][^"']*components\/k\/talk\/(composer|thread)["']/.test(s)) bad.push(`C2 ${rel}: AiTalk の中の部品だけを抜き出して置いている（AiTalk を置く）`);
  const inAi = rel.startsWith("components/ai/");
  // 会話でない書く欄は、名指しの物だけを取り除いてから見る（同じファイルに会話の書く欄を足したら赤）
  const seen = NOT_TALK[rel] ? s.replace(NOT_TALK[rel], "") : s;
  const why = !WRITE.test(seen)
    ? ""
    : inAi
      ? "会話の部品の中で書く欄を別に作っている"
      : rel.startsWith("features/F5/room/")
        ? "AI の会話の置き場で書く欄を別に作っている"
        : TALK_MOUTH.test(s)
          ? "AI の会話の口を使う画面で書く欄を別に作っている"
          : TALK_NAME.test(s)
            ? "AI に話す書く欄を別に作っている"
            : "";
  if (why) bad.push(`C3 ${rel}: ${why}（会話の書く欄は components/k/talk の 1 つだけ。画面は AiTalk を置く）`);
  if (BOX_CLASS.test(s)) bad.push(`C3 ${rel}: 会話の書く欄の見た目だけを写している（画面は AiTalk を置く）`);
  if (inAi && !AI_INPUT.includes(rel) && /<input[\s/>]/.test(s))
    bad.push(`C3 ${rel}: 会話の部品の中で 1 行の欄を作っている（asks.tsx・list.tsx・settings.tsx・artifact.tsx だけ）`);
  const shell = SHELLS.exec(s)?.[1];
  if (shell && (inAi || rel.startsWith("features/F5/room/")) && !/<AiTalk[\s/>]/.test(s))
    bad.push(`C7 ${rel}: 会話の入れ物 ${shell} の中が AiTalk でない（D-208）`);
  return bad;
}

export function check(root) {
  const bad = [];
  const web = join(root, "apps/web");
  for (const p of walk(web, /\.(ts|tsx)$/)) {
    const rel = relative(web, p).replaceAll("\\", "/");
    if (rel.startsWith("tests/")) continue;
    const s = readFileSync(p, "utf8");
    const inAi = rel.startsWith("components/ai/");
    if (!inAi && rel !== "lib/agent.ts" && rel !== "lib/auth/ext.ts" && /\b(useAgent|agentSay)\s*\(/.test(s))
      bad.push(`C1 ${rel}: useAgent／agentSay を直接呼んでいる（useAgentChat と AgentChat を使う）`);
    if (!rel.startsWith("test/")) bad.push(...talkBoxes(rel, s));
    if (/from\s+["']@(assistant-ui|ag-ui)\//.test(s)) bad.push(`C4 ${rel}: assistant-ui／AG-UI を使っている（D-103.4）`);
    for (const m of s.matchAll(/<AppShell[^>]*\bpanel=\{([^}]*)\}/g)) {
      const v = m[1].trim();
      if (v !== "false" && !(rel.startsWith("app/(dev)/") && v.includes("AssistantPanelView")))
        bad.push(`C5 ${rel}: AppShell の panel に「${v.slice(0, 40)}」を渡している（右パネルは共通の枠が出す。出さないなら false）`);
    }
  }
  const mock = join(root, "06_mockup");
  for (const p of walk(mock, /\.py$/)) {
    const rel = relative(mock, p);
    if (rel === "_composer.py") continue;
    if (/class="composer/.test(readFileSync(p, "utf8"))) bad.push(`M1 06_mockup/${rel}: 会話の入力欄を _composer.py の外で組み立てている`);
  }
  for (const d of ["v1", "v2"]) {
    for (const p of walk(join(mock, d), /\.html$/)) {
      const s = readFileSync(p, "utf8");
      const all = (s.match(/class="composer/g) ?? []).length;
      const marked = (s.match(/data-part="composer"/g) ?? []).length;
      if (all !== marked) bad.push(`M2 06_mockup/${d}/${relative(join(mock, d), p)}: 会話の入力欄 ${all} のうち ${all - marked} が共通の部品でない`);
    }
  }
  // C6 会話の見た目はモックから生成したまま（手で直すと、モックと実装が別々に育つ・L-017）
  const gen = join(root, "06_mockup/export_web_css.py");
  if (existsSync(gen)) {
    const py = process.env["PYTHON"] ?? (existsSync("/opt/homebrew/bin/python3") ? "/opt/homebrew/bin/python3" : "python3");
    const r = spawnSync(py, [gen, "--check"], { encoding: "utf8" });
    if (r.status !== 0) bad.push(`C6 apps/web/components/ai/chat.css: ${(r.stdout || r.stderr || "検査が動かない").trim()}`);
  }
  return bad;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const i = process.argv.indexOf("--root");
  const root = i > 0 ? process.argv[i + 1] : process.cwd();
  const bad = check(root);
  if (bad.length) {
    console.log(`[chat_one] FAIL — 自分のAIとの会話の別の作り ${bad.length} 件（D-103・D-208）`);
    for (const b of bad) console.log("  - " + b);
    process.exit(1);
  }
  console.log("[chat_one] PASS — 自分のAIとの会話は、コードもモックも 1 つの部品（D-103・D-208）");
}
