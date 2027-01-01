// K-2072 人数の測り：子の process の起こし方と、区切り（mark）ごとの数の受け渡し。
import { spawn, type ChildProcess } from "node:child_process";
import { performance } from "node:perf_hooks";

/** 50%・95%・最大（小数 1 桁） */
export const spread = (xs: readonly number[]): [number, number, number] => {
  const s = [...xs].sort((a, b) => a - b);
  const at = (p: number) => Math.round((s[Math.ceil(s.length * p) - 1] ?? 0) * 10) / 10;
  return [at(0.5), at(0.95), at(1)];
};

/** 子の側：mark が来るたびに、前の mark からの「1 本の線の忙しさ（0〜1）」・CPU 秒・extra の数を返す */
export function answerMarks(extra: () => object): void {
  let elu = performance.eventLoopUtilization();
  let cpu = process.cpuUsage();
  process.on("message", (m: { mark?: number }) => {
    if (m.mark === undefined) return;
    const busy = performance.eventLoopUtilization(elu).utilization;
    const used = process.cpuUsage(cpu);
    elu = performance.eventLoopUtilization();
    cpu = process.cpuUsage();
    process.send!({
      mark: m.mark,
      busy: Math.round(busy * 100) / 100,
      cpuSec: Math.round((used.user + used.system) / 1e4) / 100,
      ...extra(),
    });
  });
}

export interface Child<R> {
  ready: R;
  mark: () => Promise<Record<string, unknown>>;
  /** 溜めた記録の行を取り出す（取り出した分は消える） */
  lines: () => string[];
  stop: () => void;
}

/** 親の側：台本を子の process で起こし、ready を待つ */
export async function startChild<R>(file: string, env: Record<string, string>): Promise<Child<R>> {
  const c: ChildProcess = spawn(process.execPath, ["--import", "tsx", file], {
    env: { ...process.env, ...env },
    stdio: ["ignore", "pipe", "pipe", "ipc"],
  });
  const kept: string[] = [];
  for (const s of [c.stdout!, c.stderr!]) {
    let rest = "";
    s.on("data", (d: Buffer) => {
      const parts = (rest + d.toString("utf8")).split("\n");
      rest = parts.pop()!;
      kept.push(...parts);
    });
  }
  const ready = await new Promise<R>((ok, no) => {
    const late = setTimeout(() => no(new Error(`${file} が 90 秒で始まらない\n${kept.slice(-20).join("\n")}`)), 90_000);
    c.once("exit", (code) => no(new Error(`${file} が落ちた（${code}）\n${kept.slice(-30).join("\n")}`)));
    c.on("message", (m: { ready?: R }) => {
      if (m.ready === undefined) return;
      clearTimeout(late);
      ok(m.ready);
    });
  });
  let n = 0;
  return {
    ready,
    mark: () =>
      new Promise((ok) => {
        const id = (n += 1);
        const late = setTimeout(() => done({ lost: true }), 10_000);
        const done = (v: Record<string, unknown>) => {
          clearTimeout(late);
          c.off("message", on);
          ok(v);
        };
        const on = ({ mark, ...m }: { mark?: number }) => {
          if (mark === id) done(m);
        };
        c.on("message", on);
        if (c.connected) c.send({ mark: id });
      }),
    lines: () => kept.splice(0),
    stop: () => void c.kill("SIGKILL"),
  };
}
