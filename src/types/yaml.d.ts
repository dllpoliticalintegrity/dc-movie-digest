// The registries (scripts/*.yaml) are imported straight from YAML: Vite's yaml
// plugin hands the parsed document over; wrangler bundles the text, which
// worker/registry.ts parses. Either way the import is typed `unknown` and cast
// where it is used.
declare module '*.yaml' {
  const content: unknown
  export default content
}
