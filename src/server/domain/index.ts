// The shared domain layer. The web UI (Server Actions and pages) and the MCP
// server call only these functions, so validation and permissions are
// enforced the same way no matter who is asking.

export * from "./context";
export * from "./errors";
export * from "./permissions";
export * from "./projects";
export * from "./plan";
export * from "./proposals";
export * from "./engagement";
export * from "./roadmap";
export * from "./overview";
export * from "./files";
export * from "./metrics";
export * from "./audit";
export * from "./taxonomy";
export * from "./organizations";
export * from "./team";
export * from "./contacts";
export * from "./translations";
export * from "./account";
export * from "./exports";
export * from "./admin";
export { transferGuestActivity } from "./guests";
export * from "./embeds";
