import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { runService } from "@bus/common";
import { createApp } from "./app.js";
import { SERVICE_ID } from "./config/env.js";

await runService({
  serviceId: SERVICE_ID,
  createApp,
  appDir: join(dirname(fileURLToPath(import.meta.url)), ".."),
});
