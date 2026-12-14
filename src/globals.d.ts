/** Replaced at build time with the version from package.json (see vite.config.ts). */
declare const __APP_VERSION__: string;

declare module "*.bin?url&inline" {
  const uri: string;
  export default uri;
}
