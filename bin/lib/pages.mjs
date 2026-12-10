// Keeps the two generated pages current after a state write: the product's status page (dashboard.mjs) and the Jairus
// home page (home.mjs), which lists every product on the machine. The only module that uses both, so neither page
// depends on the other. Never fails the write it follows: the pages are views.
import fs from 'node:fs';
import path from 'node:path';
import { PAGE, writeDashboard } from './dashboard.mjs';
import { refreshHome } from './home.mjs';

/** Regenerate after a state write in `dir` (a .jairus folder): the home page (registering the product the first time), then the product page. */
export function refresh(dir) {
  if (!fs.existsSync(path.join(dir, 'jairus.json'))) return null;
  const first = !fs.existsSync(path.join(dir, PAGE));
  refreshHome({ project: path.dirname(path.resolve(dir)) });
  let page = null;
  try { page = writeDashboard(dir); } catch { page = null; }
  if (page && first) refreshHome(); // the home page links to this product's page once it exists
  return page;
}
