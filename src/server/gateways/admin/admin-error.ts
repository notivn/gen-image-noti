// Error of a gateway ADMIN call (accounts, cookies, settings). `message` is a safe Vietnamese sentence for the admin UI.
// kind: input = the admin can fix it and retry; not_found = the account is gone; unavailable = gateway down or
// misconfigured (keys / admin password). Framework-free.
export type GatewayAdminErrorKind = "input" | "not_found" | "unavailable"

export class GatewayAdminError extends Error {
  readonly kind: GatewayAdminErrorKind
  constructor(message: string, kind: GatewayAdminErrorKind = "input") {
    super(message)
    this.name = "GatewayAdminError"
    this.kind = kind
  }
}

export function isGatewayAdminError(e: unknown): e is GatewayAdminError {
  return e instanceof GatewayAdminError
}
