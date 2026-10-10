import { AREAS, THEATERS } from './theaters'
import { SITE } from './site'
import type { SeoRegistry } from './seo'

/** The registry the SPA uses for page titles (the Worker builds its own from the same YAML). */
export const REGISTRY: SeoRegistry = { site: SITE, theaters: THEATERS, areas: AREAS }
