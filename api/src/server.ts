import { app } from "./app"; import { cfg } from "./config";
export default { port: cfg.port, fetch: app.fetch, idleTimeout: 120 };
console.log("api on " + cfg.port);
