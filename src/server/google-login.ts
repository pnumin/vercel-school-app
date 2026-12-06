import { CodeChallengeMethod, OAuth2Client } from "google-auth-library";
import { z } from "zod";
import type { Env } from "./env.js";
import type { Identity } from "./models.js";
import { AppError, identity } from "./models.js";
export interface GoogleLogin {
  authorize(
    state: string,
    nonce: string,
  ): Promise<{ readonly url: string; readonly verifier: string }>;
  exchange(input: {
    readonly code: string;
    readonly verifier: string;
    readonly nonce: string;
  }): Promise<Identity>;
}
const claimsSchema = z.object({
  sub: z.string(),
  email: z.email(),
  email_verified: z.literal(true),
  name: z.string().optional(),
  nonce: z.string(),
});
export class GoogleOAuth implements GoogleLogin {
  private readonly client: OAuth2Client;
  constructor(private readonly env: Env) {
    this.client = new OAuth2Client({
      clientId: env.GOOGLE_CLIENT_ID,
      clientSecret: env.GOOGLE_CLIENT_SECRET,
      redirectUri: `${env.APP_URL}/api/auth/callback`,
    });
  }
  async authorize(state: string, nonce: string) {
    const pkce = await this.client.generateCodeVerifierAsync();
    if (!pkce.codeChallenge) throw new AppError("CONFIG", "PKCE 생성에 실패했습니다.");
    return {
      verifier: pkce.codeVerifier,
      url: this.client.generateAuthUrl({
        scope: ["openid", "email", "profile"],
        state,
        nonce,
        prompt: "select_account",
        code_challenge: pkce.codeChallenge,
        code_challenge_method: CodeChallengeMethod.S256,
      }),
    };
  }
  async exchange(input: {
    readonly code: string;
    readonly verifier: string;
    readonly nonce: string;
  }): Promise<Identity> {
    const { tokens } = await this.client.getToken({
      code: input.code,
      codeVerifier: input.verifier,
    });
    if (!tokens.id_token) throw new AppError("AUTH", "로그인 토큰을 확인하지 못했습니다.");
    const ticket = await this.client.verifyIdToken({
      idToken: tokens.id_token,
      audience: this.env.GOOGLE_CLIENT_ID,
    });
    const claims = claimsSchema.parse(ticket.getPayload());
    if (claims.nonce !== input.nonce)
      throw new AppError("AUTH", "로그인 요청이 일치하지 않습니다.");
    return identity.parse({
      sub: claims.sub,
      email: claims.email,
      name: claims.name ?? claims.email,
    });
  }
}
