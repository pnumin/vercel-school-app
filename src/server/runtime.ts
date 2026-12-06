import { createApp } from "./app";
import { RedisCoordinator } from "./coordinator";
import { readEnv } from "./env";
import { GoogleOAuth } from "./google-login";
import { GmailMailer } from "./mailer";
import { SchoolService } from "./service";
import { GoogleSheets } from "./sheets";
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
