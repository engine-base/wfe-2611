// K-2072 人数の測り：API の実体 1 つ（子の process）。Vercel の入口と同じ組み立てと本数（業務 3・認証 2）で、127.0.0.1 の空いた口で待つ。
import { serve } from "@hono/node-server";
import { loadConfig } from "@kaname/config";
import { localDriver } from "@kaname/storage/local";
import { bootApi } from "../src/server.js";
import { VERCEL_POOL, vercelFetch } from "../src/vercel.js";
import { answerMarks } from "./_capacity-child.js";

const booted = await bootApi(loadConfig(), {
  poolMax: VERCEL_POOL,
  bucketExists: async () => true,
  storageDriver: localDriver(process.env["KANAME_DEV_STORAGE_DIR"]!),
});
answerMarks(() => ({}));
serve({ fetch: vercelFetch(async () => booted), port: 0, hostname: "127.0.0.1" }, (info) =>
  process.send!({ ready: `http://127.0.0.1:${info.port}` }),
);
