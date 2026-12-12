// The version comes from the app's own package.json when the site is built (see nuxt.config.ts).
export const useSite = () => {
  const config = useRuntimeConfig();
  const version = config.public.version as string;
  // "2.7.0" is shown as "2.7", and its release page is /whats-new/2-7/
  const shortVersion = version.split('.').slice(0, 2).join('.');
  const releasePath = `/whats-new/${shortVersion.replace('.', '-')}/`;

  // Files in public/ are served under the site's base path. Bind these URLs dynamically (:src), so Vite doesn't try to
  // import them from the source tree.
  const asset = (path: string) => `${config.app.baseURL}${path.replace(/^\/+/, '')}`;
  const shot = (name: string) => asset(`screenshots/${name}.webp`);

  return { version, shortVersion, releasePath, asset, shot };
};
