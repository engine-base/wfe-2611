// 許可のモードを引数にする唯一の場所（D-104.14・D-092 ②）
import { describe, expect, it } from "vitest";
import { modeArgs, optionArgs } from "./modes";
import { buildArgs, limitReason, whyStopped } from "./runner";
import { memoryPrompt } from "./conventions";

describe("modeArgs", () => {
  it("知らない値・空は毎回聞く（manual）に倒す", () => {
    expect(modeArgs(null)).toEqual(["--permission-mode", "manual"]);
    expect(modeArgs("dontAsk")).toEqual(["--permission-mode", "manual"]);
    expect(modeArgs("--dangerously-skip-permissions")).toEqual(["--permission-mode", "manual"]);
  });
  it("本人が選んだ値はそのまま渡す（全部許可も、選んだときだけ）", () => {
    expect(modeArgs("acceptEdits")).toEqual(["--permission-mode", "acceptEdits"]);
    expect(modeArgs("bypassPermissions")).toEqual(["--permission-mode", "bypassPermissions"]);
  });
});

describe("optionArgs", () => {
  it("形が怪しいモデル・強さ・ルールは渡さない", () => {
    expect(
      optionArgs({
        model: "opus; rm -rf",
        effort: "ultra",
        allowed_tools: ["Bash(git status)", "Bash(x\ny)", "--bad"],
      }),
    ).toEqual(["--allowedTools", "Bash(git status)"]);
  });
  it("モデル・強さ・いつも許可のルールを渡す", () => {
    expect(optionArgs({ model: "sonnet", effort: "high", allowed_tools: ["Edit", "Bash(npm test)"] })).toEqual([
      "--model",
      "sonnet",
      "--effort",
      "high",
      "--allowedTools",
      "Edit",
      "Bash(npm test)",
    ]);
  });
});

describe("buildArgs", () => {
  it("書きながらの返事を受け、続きから再開し、可変長のルールは最後に置く", () => {
    const a = buildArgs(
      {
        job_id: "j",
        prompt: "p",
        agent_session_id: "s-1",
        conversation_id: null,
        permission_mode: "plan",
        allowed_tools: ["Edit"],
      },
      ["/tmp/k"],
    );
    expect(a).toContain("--include-partial-messages");
    expect(a.slice(a.indexOf("--resume"), a.indexOf("--resume") + 2)).toEqual(["--resume", "s-1"]);
    expect(a.slice(a.indexOf("--permission-mode"), a.indexOf("--permission-mode") + 2)).toEqual([
      "--permission-mode",
      "plan",
    ]);
    expect(a.slice(a.indexOf("--add-dir"), a.indexOf("--add-dir") + 2)).toEqual(["--add-dir", "/tmp/k"]);
    expect(a.slice(-2)).toEqual(["--allowedTools", "Edit"]);
    expect(a).not.toContain("--dangerously-skip-permissions");
  });
  it("会話の仕事にだけ Kaname の書き方を渡す（会話の無い仕事＝記憶のまとめには渡さない）", () => {
    const chat = buildArgs({ job_id: "j", prompt: "p", agent_session_id: null, conversation_id: "c" });
    expect(chat[chat.indexOf("--append-system-prompt") + 1]).toContain("[[覚える:");
    expect(buildArgs({ job_id: "j", prompt: "p", agent_session_id: null, conversation_id: null })).not.toContain(
      "--append-system-prompt",
    );
  });
});

describe("limitReason・whyStopped（E-LIM-010・K-2042）", () => {
  const now = new Date(2026, 8, 27, 15, 0);
  const at = new Date(2026, 8, 27, 18, 40).getTime() / 1000;
  const LOGIN = "Claude Code にログインできていません";
  const failed = (more: Record<string, unknown>) =>
    JSON.stringify({ type: "result", subtype: "success", is_error: true, terminal_reason: "api_error", ...more });

  it("K2042-BRG-001 使い切った枠と戻る時刻だけを言う。今日でなければ日付も付ける", () => {
    expect(limitReason({ window: "five_hour", resets_at: at }, now)).toBe(
      "Claude の 5 時間の枠を使い切ったので止まりました。18:40 に戻ります",
    );
    const later = new Date(2026, 9, 2, 9, 5).getTime() / 1000;
    expect(limitReason({ window: "week", resets_at: later }, now)).toBe(
      "Claude の週の枠を使い切ったので止まりました。10/2 9:05 に戻ります",
    );
  });
  it("K2042-BRG-002 戻る時刻・どの枠かの値が無ければ、その分は言わない", () => {
    expect(limitReason({ window: "week", resets_at: null }, now)).toBe("Claude の週の枠を使い切ったので止まりました");
    expect(limitReason({ window: null, resets_at: null }, now)).toBe("Claude の枠を使い切ったので止まりました");
  });
  it("K2042-BRG-003 枠切れは api_error で来ても、ログインの文にしない", () => {
    const said = whyStopped(failed({ result: "You've hit your limit" }), "", null, {
      window: "five_hour",
      resets_at: at,
    });
    expect(said).toContain("Claude の 5 時間の枠を使い切ったので止まりました");
    expect(said).not.toContain(LOGIN);
  });
  it("K2042-BRG-004 ログインの失敗とはっきり分かる時は、枠の知らせが在ってもログインの文", () => {
    const hit = { window: "five_hour" as const, resets_at: at };
    expect(whyStopped(failed({ result: "Failed to authenticate: OAuth session expired" }), "", null, hit)).toContain(
      LOGIN,
    );
    expect(whyStopped(failed({}), "", null)).toContain(LOGIN);
  });
  it("K2042-BRG-005 字に rate や limit が在るだけでは「使い切った」と言わない", () => {
    for (const err of ["failed to generate output", "memory limit exceeded", "usage: claude [options]"]) {
      const said = whyStopped("", err, 1);
      expect(said).toContain("途中で終わりました");
      expect(said).not.toContain("使い切った");
    }
    expect(whyStopped('{"subtype":"error","error":"rate_limit"}', "", 1)).not.toContain("使い切った");
  });
});

describe("memoryPrompt（D-105.8）", () => {
  it("決まりは上の層ほど強く本人の頼みより優先、好みは本人に近いほど強い、の順で渡す。記憶が無ければ何も足さない", () => {
    const p = memoryPrompt([
      { kind: "rule", scope: "会社", personal: false, body: "値引きは部長の承認が要る" },
      { kind: "rule", scope: "本人", personal: true, body: "見積は税抜" },
      { kind: "preference", scope: "本人", personal: true, body: "宛名は御中" },
      { kind: "preference", scope: "会社", personal: false, body: "敬語は丁寧に" },
    ]);
    expect(p.indexOf("値引き")).toBeLessThan(p.indexOf("見積は税抜"));
    expect(p.indexOf("宛名は御中")).toBeLessThan(p.indexOf("敬語は丁寧に"));
    expect(p).toContain("決まりとぶつかったら");
    expect(memoryPrompt([])).toBe("");
    const args = buildArgs({
      job_id: "j",
      prompt: "p",
      agent_session_id: null,
      conversation_id: "c",
      memories: [{ kind: "rule", scope: "会社", personal: false, body: "値引き禁止" }],
    });
    expect(args[args.indexOf("--append-system-prompt") + 1]).toContain("[会社] 値引き禁止");
  });
});
