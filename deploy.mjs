// Publishes this site to https://grayton.pages.dev (Cloudflare Pages, free plan).
// First time on a new computer: npx wrangler@4 login
import { execSync } from 'node:child_process'
import { cpSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'

// Upload from a temporary folder so only the website files are published.
const temp = mkdtempSync(path.join(tmpdir(), 'grayton-'))
const site = path.join(temp, 'site')
try {
  for (const item of ['index.html', 'css', 'js', 'plans', 'renders']) cpSync(item, path.join(site, item), { recursive: true })
  writeFileSync(path.join(site, '_headers'), '/renders/*\n  Cache-Control: public, max-age=86400\n\n/plans/*\n  Cache-Control: public, max-age=86400\n')
  execSync(`npx -y wrangler@4 pages deploy "${site}" --project-name grayton --branch main --force`, {
    cwd: temp,
    stdio: 'inherit',
    env: { ...process.env, WRANGLER_SEND_METRICS: 'false' },
  })
} finally {
  rmSync(temp, { recursive: true, force: true })
}
