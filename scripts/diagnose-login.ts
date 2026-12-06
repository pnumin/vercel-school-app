import { createPrivateKey } from "node:crypto";
import { RedisCoordinator } from "../src/server/coordinator";
import { readEnv } from "../src/server/env";
import { GoogleSheets } from "../src/server/sheets";

const env = readEnv();
const placeholders = Object.entries(env)
  .filter(([, v]) =>
    /YOUR_KEY|your_google_client_secret|your_web_client|your_NEW_spreadsheet_id|your_upstash_token|your_sender|your_google_app_password|replace_with_/i.test(
      v,
    ),
  )
  .map(([key]) => key);
console.log(
  JSON.stringify({
    stage: "configuration",
    placeholderFields: placeholders,
    localOrigin: env.APP_URL === "http://localhost:3000",
    oauthClientIdFormat: env.GOOGLE_CLIENT_ID.endsWith(".apps.googleusercontent.com"),
  }),
);
let keyValid = false;
try {
  keyValid = createPrivateKey(env.GOOGLE_SERVICE_ACCOUNT_PRIVATE_KEY).asymmetricKeyType === "rsa";
} catch (error) {
  if (!(error instanceof Error)) throw error;
}
console.log(JSON.stringify({ stage: "service_account_key", valid: keyValid }));
try {
  console.log(
    JSON.stringify({
      stage: "redis_connection",
      result: await new RedisCoordinator(env).redis.ping(),
    }),
  );
} catch (error) {
  console.log(
    JSON.stringify({
      stage: "redis_connection",
      ok: false,
      type: error instanceof Error ? error.name : "Unknown",
    }),
  );
}
if (keyValid) {
  try {
    const data = await new GoogleSheets(env).read();
    console.log(JSON.stringify({ stage: "sheets_read", ok: true, tables: Object.keys(data) }));
  } catch (error) {
    console.log(
      JSON.stringify({
        stage: "sheets_read",
        ok: false,
        type: error instanceof Error ? error.name : "Unknown",
      }),
    );
  }
}
