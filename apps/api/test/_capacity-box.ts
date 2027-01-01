// K-2072 人数の測り：Supabase の無料の形に近づけた DB の箱（CI の台の docker）と、その箱の数の読み方（台の側の cgroup・/proc から読むので DB に手間を掛けない）。
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import pg from "pg";
import { wait } from "./_memory-kit.js";

const NAME = "k2072-capacity-db";
const PORT = 5440;
export const BOX_URL = `postgres://postgres:postgres@127.0.0.1:${PORT}/kaname_test`;
const run = (cmd: string, ...args: string[]): string => execFileSync(cmd, args, { encoding: "utf8" }).trim();
const tryRun = (cmd: string, ...args: string[]): string => {
  try {
    return run(cmd, ...args);
  } catch (e) {
    return `できない：${(e as Error).message.split("\n")[0]}`;
  }
};
/** 分かっている設定：max_connections 60（Supabase の文書・Nano）。ほかは supabase/postgres の postgresql.conf.j2 の既定。無料の台の実際の値は読んでいない */
const SETTINGS = [
  "max_connections=60",
  "shared_buffers=128MB",
  "effective_cache_size=128MB",
  "checkpoint_completion_target=0.5",
  "checkpoint_flush_after=256kB",
  "shared_preload_libraries=pg_stat_statements",
];

async function answers(): Promise<void> {
  for (let ok = 0, i = 0; ok < 2; i += 1) {
    if (i > 120) throw new Error("DB の箱が答えない");
    const c = new pg.Client({ connectionString: BOX_URL });
    c.on("error", () => undefined);
    ok = await c.connect().then(
      () => ok + 1,
      () => 0,
    );
    await c.end().catch(() => undefined);
    await wait(1_000);
  }
}
/** 上限なしで起こす（種を入れる間は絞らない） */
export async function startBox(): Promise<void> {
  tryRun("docker", "rm", "-f", NAME);
  const image = run("docker", "inspect", "-f", "{{.Config.Image}}", "ci-postgres");
  const env = ["-e", "POSTGRES_PASSWORD=postgres", "-e", "POSTGRES_DB=kaname_test"];
  run("docker", "run", "-d", "--name", NAME, ...env, "-p", `${PORT}:5432`, image, "postgres", ...SETTINGS.flatMap((s) => ["-c", s]));
  await answers();
}
export const stopBox = (): string => tryRun("docker", "rm", "-f", NAME);

export interface Limits {
  /** 元から使っている分（MB）。その分だけメモリと swap を初めから減らす */
  held: { ram: number; swap: number } | null;
  cpus: number;
  /** 毎日の仕事のほかに、契約の読む口を広く混ぜるか（接続が太る形） */
  wide?: boolean;
  /** ディスクを、使い切った後の速さ（文書の Nano の下の値：250 IOPS・5 MB/秒）に絞るか */
  slowDisk: boolean;
}
const RAM = 432;
const SWAP = 1024;
const text = (path: string): string => readFileSync(path, "utf8");
const pairs = (s: string): Record<string, number> =>
  Object.fromEntries(s.split("\n").flatMap((l) => (l ? [[l.split(" ")[0]!, Number(l.split(" ")[1])]] : [])));
const mb = (bytes: number): number => Math.round(bytes / 1048576);
const line = (s: string, k: string): number => Number(new RegExp(`^${k}:\\s+(\\d+)`, "m").exec(s)?.[1] ?? 0) / 1024;

export interface Box {
  /** CPU を絞る（API が始まってから掛ける。始まりの確かめまで遅くしない） */
  squeezeCpu: () => string;
  about: Record<string, unknown>;
  /** 今の大きさ（MB） */
  memory: () => Record<"used" | "anon" | "file" | "shmem" | "swap" | "procs" | "procsAnon" | "procsSwap" | "biggest", number>;
  /** 始めからの合計（差を取って使う） */
  totals: () => Record<string, number>;
}

/** 立ち上げ直して控えを空にし、上限を掛けて、読み方を返す */
export async function squeeze(l: Limits): Promise<Box> {
  // 止めてから台の控えを全部捨てる：ファイルの書き込みは「初めて触った箱」の分として数えられ・絞られるので、
  //   立ち上げ直すだけだと、DB の記録（WAL）の書き込みが前の箱の分のまま残り、数にも上限にも入らない
  run("docker", "stop", "-t", "60", NAME);
  run("sync");
  run("sudo", "sh", "-c", "echo 3 > /proc/sys/vm/drop_caches");
  run("docker", "start", NAME);
  await answers();
  await wait(5_000);
  const pid = run("docker", "inspect", "-f", "{{.State.Pid}}", NAME);
  const scope = text(`/proc/${pid}/cgroup`).trim().split("::")[1]!;
  const dir = `/sys/fs/cgroup${scope}`;
  const read = (f: string): string => text(`${dir}/${f}`);
  const idle = mb(pairs(read("memory.stat"))["anon"]!);
  // 元から使っている分（画面の Used）には、何もしていない Postgres 自身の分も入っているので、CI の箱の分を足し戻す
  const ram = l.held ? RAM - l.held.ram + idle : RAM;
  const swap = l.held ? SWAP - l.held.swap : SWAP;
  const swaps = text("/proc/swaps").trim().split("\n").slice(1).map((x) => x.split(/\s+/));
  if (swaps.reduce((a, x) => a + Number(x[2]), 0) < SWAP * 1024) {
    run("sudo", "fallocate", "-l", "2G", "/k2072.swap");
    run("sudo", "chmod", "600", "/k2072.swap");
    run("sudo", "mkswap", "/k2072.swap");
    run("sudo", "swapon", "/k2072.swap");
    swaps.push(["/k2072.swap", "file", String(2 * 1024 * 1024)]);
  }
  run("docker", "update", "--memory", `${ram}m`, "--memory-swap", `${ram + swap}m`, NAME);
  let disk = "絞らない";
  if (l.slowDisk) {
    const places = ["/var/lib/docker", ...swaps.filter((x) => x[1] === "file").map((x) => x[0]!)];
    const props = places.flatMap((p) => [
      `IOReadIOPSMax=${p} 250`,
      `IOWriteIOPSMax=${p} 250`,
      `IOReadBandwidthMax=${p} 5M`,
      `IOWriteBandwidthMax=${p} 5M`,
    ]);
    disk = tryRun("sudo", "systemctl", "set-property", "--runtime", scope.split("/").pop()!, ...props);
  }
  const memory: Box["memory"] = () => {
    const stat = pairs(read("memory.stat"));
    const procs = read("cgroup.procs")
      .split("\n")
      .filter(Boolean)
      .flatMap((p) => {
        try {
          const s = text(`/proc/${p}/status`);
          return [{ anon: line(s, "RssAnon"), swap: line(s, "VmSwap") }];
        } catch {
          return []; // 読む間に閉じた process
        }
      });
    const sum = (f: (p: (typeof procs)[number]) => number) => Math.round(procs.reduce((a, p) => a + f(p), 0));
    return {
      used: mb(Number(read("memory.current"))),
      anon: mb(stat["anon"]!),
      file: mb(stat["file"]!),
      shmem: mb(stat["shmem"]!),
      swap: mb(Number(read("memory.swap.current"))),
      procs: procs.length,
      procsAnon: sum((p) => p.anon),
      procsSwap: sum((p) => p.swap),
      biggest: Math.round(Math.max(0, ...procs.map((p) => p.anon + p.swap))),
    };
  };
  const stall = (f: string, kind: string): number =>
    Number(new RegExp(`^${kind} .*total=(\\d+)`, "m").exec(read(f))?.[1] ?? 0) / 1e6;
  const io = (k: string): number =>
    [...read("io.stat").matchAll(new RegExp(`\\b${k}=(\\d+)`, "g"))].reduce((a, m) => a + Number(m[1]), 0);
  const totals: Box["totals"] = () => {
    const stat = pairs(read("memory.stat"));
    const cpu = pairs(read("cpu.stat"));
    const host = text("/proc/stat").split("\n")[0]!.split(/\s+/).slice(1, 9).map(Number);
    return {
      cpuSec: cpu["usage_usec"]! / 1e6,
      cpuHeldSec: (cpu["throttled_usec"] ?? 0) / 1e6,
      stallCpuSec: stall("cpu.pressure", "some"),
      stallMemSec: stall("memory.pressure", "some"),
      stallIoSec: stall("io.pressure", "some"),
      majorFaults: stat["pgmajfault"]!,
      swapInPages: stat["workingset_refault_anon"] ?? 0,
      readOps: io("rios"),
      writeOps: io("wios"),
      readMB: io("rbytes") / 1048576,
      writeMB: io("wbytes") / 1048576,
      oomKill: pairs(read("memory.events"))["oom_kill"]!,
      hostBusy: (host[0]! + host[1]! + host[2]! + host[5]! + host[6]!) / 100,
    };
  };
  const squeezeCpu = (): string => {
    run("docker", "update", "--cpus", String(l.cpus), NAME);
    return read("cpu.max").trim();
  };
  return {
    squeezeCpu,
    about: {
      limits: l,
      idleAnonMB: idle,
      ramMB: ram,
      swapMB: swap,
      hostCpus: run("nproc"),
      hostMemMB: Math.round(line(text("/proc/meminfo"), "MemTotal")),
      swappiness: text("/proc/sys/vm/swappiness").trim(),
      swaps: swaps.map((x) => x.slice(0, 3)),
      disk,
      files: Object.fromEntries(["memory.max", "memory.swap.max", "io.max"].map((f) => [f, read(f).trim()])),
      settings: SETTINGS,
    },
    memory,
    totals,
  };
}
