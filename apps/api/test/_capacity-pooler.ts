// K-2072 人数の測り：束ね役の代わり（子の process。人の側・API の側と CPU の 1 本を取り合わないように分ける）。
import { startPooler } from "./_pooler.js";
import { answerMarks } from "./_capacity-child.js";
import { spread } from "./_capacity-child.js";

const pooler = await startPooler(process.env["CAP_DB"]!, Number(process.env["CAP_SIZE"]));
let openedBefore = 0;
answerMarks(() => {
  const waits = pooler.waits.splice(0);
  const opened = pooler.opened.slice(openedBefore);
  openedBefore = pooler.opened.length;
  const of = (user: string) => ({
    wait: spread(waits.filter((w) => w.user === user).map((w) => w.ms)),
    turns: waits.filter((w) => w.user === user).length,
    opened: opened.filter((o) => o.user === user).length,
  });
  return { app: of("kaname_app"), auth: of("kaname_auth") };
});
process.send!({ ready: { app: pooler.url("kaname_app"), auth: pooler.url("kaname_auth") } });
