import { serve } from "@hono/node-server";
import { productionApp } from "../src/server/runtime";

const backend = serve({ fetch: productionApp().fetch, hostname: "127.0.0.1", port: 3001 });
const vite = Bun.spawn(
  ["bun", "x", "vite", "--host", "localhost", "--port", "3000", "--strictPort"],
  { stdout: "inherit", stderr: "inherit" },
);
process.on("SIGINT", () => {
  vite.kill();
  backend.close();
});
await vite.exited;
backend.close();
