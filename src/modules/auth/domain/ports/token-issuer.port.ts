/**
 * Port for issuing JWT tokens. Lives in the auth domain so that other bounded
 * contexts (e.g. treasury E2E config) can inject it without depending on
 * auth/application internals.
 */
export interface TokenIssuerPort {
  sign(payload: Record<string, unknown>): string;
}

export const TOKEN_ISSUER = Symbol('TOKEN_ISSUER');
