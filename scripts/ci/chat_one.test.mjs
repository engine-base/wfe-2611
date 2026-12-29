// chat_one の検査の検査：何も無ければ緑・違反を置くと赤・片付けると緑（L-019）
import { existsSync, mkdtempSync, mkdirSync, readFileSync, writeFileSync, rmSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { check } from "./chat_one.mjs";
const r = mkdtempSync(join(tmpdir(), "chat-one-"));
const put = (p, s) => { mkdirSync(join(r, p, ".."), { recursive: true }); writeFileSync(join(r, p), s); };
put("apps/web/components/k/talk/composer.tsx", "<textarea className='k-aitalk-write' />");
put("apps/web/components/ai/agent-chat.tsx", "// 前の <Conversation> は無い\nexport function AgentChat() { return <AiTalk port={port} />; }");
put("apps/web/components/ai/artifact.tsx", '<textarea\n  className="aedit" />');
put("apps/web/features/F5/room/talk.tsx", "export function TalkBody() { return <AiTalk port={port} />; }");
put("apps/web/features/F5/room/create-talk.tsx", 'export function CreateChat() { return <><TextArea label={<Label text="本文" mark={m} />} name="body" /><AiTalk port={port} /></>; }');
// 会話でない書く欄は、会話の置き場の外ならこれまでどおり置ける
put("apps/web/features/F6/thread/views.tsx", '<textarea aria-label="コメントを書く" />');
put("apps/web/app/(app)/x/page.tsx", "const chat = useAgentChat(); <AgentChat chat={chat} /> <AppShell panel={false}>");
put("06_mockup/_composer.py", 'x = \'<div class="composer" data-part="composer">\'');
put("06_mockup/v1/v1-a.html", '<div class="composer" data-part="composer"></div>');
const expect = (n, why, id = "") => { const b = check(r); if (b.length !== n || !b.every((x) => x.startsWith(id))) { console.error(`[chat_one self-test] NG ${why}: ${b.length} 件`, b); process.exit(1); } };
expect(0, "きれいな状態は緑");
put("apps/web/app/(app)/y/page.tsx", "const a = useAgent(true); <Conversation agent={a} />");
put("apps/web/components/ai/panel.tsx", "import { X } from '@assistant-ui/react'; <textarea />");
put("apps/web/app/(app)/z/page.tsx", "<AppShell panel={<Other />}>");
put("06_mockup/_shell.py", 'y = \'<div class="composer">\'');
put("06_mockup/v1/v1-b.html", '<div class="composer"></div>');
expect(7, "C1・C2・C3・C4・C5・M1・M2 の 7 件が赤");
for (const p of ["apps/web/app/(app)/y/page.tsx", "apps/web/components/ai/panel.tsx", "apps/web/app/(app)/z/page.tsx", "06_mockup/_shell.py", "06_mockup/v1/v1-b.html"]) rmSync(join(r, p));
expect(0, "片付けたら緑");
// 会話の書く欄の別の作りは、どこに置いても赤・片付けると緑（D-208）。1 つずつ置いて、そのたびに片付ける
const wrong = [
  ["C2", "components/ai/x.tsx", "<Conversation agent={a} />", "会話の部品の中でも前の部品は置けない"],
  ["C2", "features/F7/x.tsx", 'import { TalkComposer } from "@/components/k/talk/composer";', "AiTalk の中の部品の抜き出し"],
  ["C3", "components/ai/composer.tsx", "<textarea />", "前の書く欄の復活"],
  ["C3", "components/ai/artifact.tsx", '<textarea className="aedit" /><textarea />', "成果物の欄のほかにもう 1 つ"],
  ["C3", "components/ai/x.tsx", "<input />", "会話の部品の 1 行の欄"],
  ["C3", "features/F5/room/x.tsx", '<textarea aria-label="メモ" />', "部屋の置き場の書く欄"],
  ["C3", "features/F5/room/x.tsx", "<div contentEditable />", "部屋の置き場の contentEditable"],
  ["C3", "features/F5/room/x.tsx", '<TextArea label="話す" name="body" />', "部屋の置き場の入力の部品"],
  ["C3", "app/(work)/x/page.tsx", "const t = useTalk(id); return <textarea />;", "app 側で会話の口を使う画面の書く欄"],
  ["C3", "app/(work)/x/page.tsx", 'import { TalkBody } from "@/features/F5/room/talk"; const a = <textarea />;', "入れ物の横にもう 1 つの書く欄"],
  ["C3", "features/F4/x.tsx", '<textarea aria-label="自分のAI に話す" />', "名前が AI に話すの書く欄"],
  ["C3", "features/F4/x.tsx", "<TextArea label={`${me}のAI に聞く`} />", "名前が AI に聞くの入力の部品"],
  ["C3", "app/(work)/x/page.tsx", '<div className="k-aitalk-box"><p /></div>', "見た目だけの写し"],
  ["C7", "features/F5/room/ticket-talk.tsx", "export function AiPanel() { return <ol />; }", "入れ物の中が AiTalk でない"],
];
for (const [id, p, src, why] of wrong) {
  const at = "apps/web/" + p;
  const before = existsSync(join(r, at)) ? readFileSync(join(r, at), "utf8") : null;
  put(at, src);
  expect(1, `${id} ${why}：赤`, id);
  if (before === null) rmSync(join(r, at));
  else put(at, before);
  expect(0, `${id} ${why}：片付けたら緑`);
}
rmSync(r, { recursive: true });
console.log(`[chat_one self-test] OK（何も無ければ緑・7 種の違反と、会話の書く欄の別の作り ${wrong.length} 通りを赤・片付けると緑）`);
