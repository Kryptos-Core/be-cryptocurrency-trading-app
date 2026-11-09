/**
 * Jest-only CJS shim for `@nestjs/terminus/dist/utils/checkPackage.util.js`.
 *
 * The upstream module uses `import.meta.resolve()`, which has no CommonJS
 * equivalent. Because the Jest runtime transpiles the ESM-only `@nestjs/terminus`
 * package to CommonJS, `import.meta` is a parse-time `SyntaxError` and the
 * whole module fails to load.
 *
 * `require.resolve` is the CommonJS counterpart of `import.meta.resolve`: both
 * resolve a specifier to a path without evaluating the module. The only
 * behavioural difference is the resolution base — `import.meta.resolve` uses
 * the importing module's URL, while `require.resolve` uses the calling
 * module's directory — so the resolution paths are widened to cover the
 * project's `node_modules` root.
 *
 * The production build is unaffected: `nest build` bundles with webpack, which
 * handles the ESM package natively.
 */

/**
 * Resolve a package name the way `import.meta.resolve` would, without
 * evaluating the module.
 */
function resolvePackage(packageName: string): string {
  return require.resolve(packageName, {
    paths: [__dirname, process.cwd()],
  });
}

/**
 * Asserts that the given optional peer packages are installed, without loading
 * them. Mirrors the upstream contract: a missing peer is a wiring mistake and
 * aborts the bootstrap.
 */
export function assertPackages(packageNames: string[], reason: string): void {
  const missing = packageNames.filter((packageName) => {
    try {
      resolvePackage(packageName);
      return false;
    } catch {
      return true;
    }
  });
  if (missing.length) {
    throw new Error(
      `The "${missing.join('", "')}" package${missing.length > 1 ? 's are' : ' is'} missing. ` +
        `Please, make sure to install the librar${missing.length > 1 ? 'ies' : 'y'} ` +
        `(${missing.length > 1 ? 'are' : 'is'} ${missing.join('", "')}) to take advantage of ${reason}.`,
    );
  }
}

/** Cache of already-loaded packages, keyed by package name. */
const packageCache = new Map<string, unknown>();

/** Loads a single optional peer package, caching it after its first load. */
export async function loadPackage(packageName: string): Promise<any> {
  const cached = packageCache.get(packageName);
  if (cached) {
    return cached;
  }
  const pkg = await import(packageName);
  packageCache.set(packageName, pkg);
  return pkg;
}

/** Loads the given optional peer packages, caching each one after its first load. */
export async function loadPackages(packageNames: string[]): Promise<any[]> {
  return await Promise.all(packageNames.map(loadPackage));
}
