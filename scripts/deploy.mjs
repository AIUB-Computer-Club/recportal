// Build + deploy over SSH. Used by GitHub Actions and for manual deploys (npm run deploy).
//
// Environment (defaults match the AIUBCC server):
//   DEPLOY_HOST     ssh host or ~/.ssh/config alias          (default: aiubcc)
//   DEPLOY_APP_DIR  app folder, relative to the remote home   (default: public_html/recportal)
//   APP_URL         public URL used for the health check      (default: https://recportal.aiubcc.org)
// Flags:
//   --skip-build    deploy the existing release/recportal.tar.gz
import { execFileSync, execSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const host = process.env.DEPLOY_HOST || 'aiubcc';
const appDir = process.env.DEPLOY_APP_DIR || 'public_html/recportal';
const appUrl = process.env.APP_URL || 'https://recportal.aiubcc.org';

if (!process.argv.includes('--skip-build')) {
  execSync('node scripts/package.mjs', { cwd: root, stdio: 'inherit' });
}

const remoteBundle = `tmp/recportal-${Date.now()}.tar.gz`;
console.log(`\n==> Uploading bundle to ${host}`);
execFileSync('scp', ['-q', join(root, 'release', 'recportal.tar.gz'), `${host}:${remoteBundle}`], { stdio: 'inherit' });

console.log(`==> Deploying to ${appUrl}`);
execFileSync('ssh', [host, `bash -s -- "$HOME/${remoteBundle}" "$HOME/${appDir}" "${appUrl}"`], {
  input: readFileSync(join(root, 'scripts', 'remote-deploy.sh'), 'utf8').replace(/\r\n/g, '\n'),
  stdio: ['pipe', 'inherit', 'inherit']
});
