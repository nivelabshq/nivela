/**
 * Blocks installs with any package manager other than pnpm.
 * It is local on purpose: `npx only-allow pnpm` would download and run code from the
 * registry on every install, bypassing minimumReleaseAge.
 * Last line of defense: devEngines and engines in package.json stop npm and yarn earlier.
 */
const userAgent = process.env.npm_config_user_agent ?? '';

if (!userAgent.startsWith('pnpm/')) {
  console.error('\n  This project uses pnpm. Run `pnpm install`, not npm or yarn.\n');
  process.exit(1);
}
