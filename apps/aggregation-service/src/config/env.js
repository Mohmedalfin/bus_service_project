import { loadServiceConfig } from "@bus/common";

export const SERVICE_ID = "aggregation-service";
export const loadConfig = (env = process.env) => loadServiceConfig(SERVICE_ID, env);
