import { spawnSync } from "node:child_process";
import { mkdir, mkdtemp, readdir, readFile, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { pathToFileURL } from "node:url";
import ts from "typescript";
import { expect, it } from "vitest";

it("loads the transpiled ESM Vercel handler without cold-start crashes or configured credentials", async () => {
  const folder = await mkdtemp(path.resolve(".qa-node-"));
  try {
    for (const sourceDir of ["src/server", "api"]) {
      await mkdir(path.join(folder, sourceDir), { recursive: true });
      for (const file of await readdir(sourceDir)) {
        if (!file.endsWith(".ts")) continue;
        const source = await readFile(path.join(sourceDir, file), "utf8");
        const compiled = ts.transpileModule(source, {
          compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
        }).outputText;
        await writeFile(path.join(folder, sourceDir, file.replace(/\.ts$/, ".js")), compiled);
      }
    }
    const entry = pathToFileURL(path.join(folder, "api/index.js")).href;
    const child = spawnSync(
      process.execPath,
      [
        "--input-type=module",
        "-e",
        "try {\n const entry=await import(" +
          JSON.stringify(entry) +
          ");\n const {createServer}=await import('node:http');\n const server=createServer(entry.default);\n await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));\n const address=server.address();\n const response=await fetch('http://127.0.0.1:'+address.port+'/api/state');\n const body=await response.json();\n console.log(JSON.stringify({loaded:typeof entry.default==='function',status:response.status,code:body.code,mentionsFields:body.error.includes('APP_URL')}));\n server.closeAllConnections();await new Promise(resolve=>server.close(resolve));\n} catch(error) {console.log(JSON.stringify({loaded:false,type:error.name,code:error.code}));process.exitCode=1;}",
      ],
      {
        encoding: "utf8",
        env: { PATH: process.env["PATH"], SystemRoot: process.env["SystemRoot"] },
      },
    );
    expect(child.stdout.trim()).toBe(
      JSON.stringify({ loaded: true, status: 500, code: "SERVER_CONFIG", mentionsFields: true }),
    );
    expect(child.status).toBe(0);
  } finally {
    await rm(folder, { recursive: true, force: true });
  }
});
