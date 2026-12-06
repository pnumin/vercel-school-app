import { createApp } from "./app.js";
import { RedisCoordinator } from "./coordinator.js";
import { readEnv } from "./env.js";
import { GoogleOAuth } from "./google-login.js";
import { GmailMailer } from "./mailer.js";
import { SchoolService } from "./service.js";
import { GoogleSheets } from "./sheets.js";
export function productionApp() {
  const env = readEnv();
  const coordinator = new RedisCoordinator(env);
  const service = new SchoolService({
    coordinator,
    store: new GoogleSheets(env),
    mailer: new GmailMailer(env),
    settings: { appUrl: env.APP_URL, contact: env.CONTACT_EMAIL, privacy: env.PRIVACY_NOTICE },
  });
  return createApp({
    service,
    coordinator,
    google: new GoogleOAuth(env),
    security: { url: env.APP_URL, secret: env.AUTH_SECRET, cronSecret: env.CRON_SECRET },
  });
}
