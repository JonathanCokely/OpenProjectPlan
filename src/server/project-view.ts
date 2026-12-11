import "server-only";
import { cache } from "react";
import { getLocalizer, loadProject, type Localizer } from "./domain";
import { getLocale } from "./i18n";
import { getCtx } from "./session";

/**
 * How to show a project's text in the page's language, shared by the project layout
 * and its pages within one request. `original` skips the translation (the "Show the
 * original" link).
 */
export const getProjectLocalizer = cache(async (slug: string, original = false): Promise<Localizer> => {
  const ctx = await getCtx();
  const { project } = await loadProject(ctx, slug);
  return getLocalizer(ctx, project, await getLocale(), { original });
});
