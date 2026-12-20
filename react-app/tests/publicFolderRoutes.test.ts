import { describe, expect, it } from 'vitest';
import { existsSync, readFileSync, statSync } from 'node:fs';
import { resolve } from 'node:path';

// Apache serves a real folder before the app: public/<name>/ turns the page
// /<name> into a 403 on the live site, while dev and preview look fine.
describe('public folders never shadow a page', () => {
  const root = resolve(__dirname, '..');
  const routes = [...readFileSync(resolve(root, 'src/App.tsx'), 'utf8').matchAll(/path="\/([a-z0-9-]+)/g)].map((m) => m[1]);
  const htaccess = readFileSync(resolve(root, 'public/.htaccess'), 'utf8');

  it('reads the routes', () => expect(routes).toContain('offer'));
  it.each([...new Set(routes)])('/%s', (name) => {
    const dir = resolve(root, 'public', name);
    const shadowed = existsSync(dir) && statSync(dir).isDirectory();
    expect(shadowed && !htaccess.includes(`RewriteRule ^${name}/?$ index.html [L]`)).toBe(false);
  });
});
