/**
 * Où est la base de données ?
 *  - en local : un fichier SQLite (data/cadence.db) ;
 *  - en ligne (Vercel) : une base libSQL hébergée (Turso). L'intégration Vercel ↔ Turso
 *    injecte des variables dont le nom peut porter un préfixe : on les cherche toutes.
 */
function findEnv(pattern: RegExp, accept: (value: string) => boolean = () => true): string | undefined {
  for (const [key, value] of Object.entries(process.env)) {
    if (value && pattern.test(key) && accept(value)) return value;
  }
  return undefined;
}

const isRemote = (v: string) => /^(libsql|https?|wss?):\/\//.test(v);

export function databaseConfig(): { url: string; authToken?: string } | null {
  const url =
    process.env.DATABASE_URL ??
    process.env.TURSO_DATABASE_URL ??
    findEnv(/(^|_)(TURSO_)?DATABASE_URL$/, isRemote) ??
    findEnv(/^(LIBSQL|TURSO)_URL$|_LIBSQL_URL$/, isRemote);
  const authToken =
    process.env.DATABASE_AUTH_TOKEN ??
    process.env.TURSO_AUTH_TOKEN ??
    findEnv(/(TURSO|LIBSQL|DATABASE)(_DATABASE)?_AUTH_TOKEN$/);

  if (url) return { url, authToken };
  // Sur Vercel, le disque n'est pas permanent : un fichier local perdrait tout.
  if (process.env.VERCEL) return null;
  return { url: "file:./data/cadence.db" };
}
