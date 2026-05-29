#!/usr/bin/env node
// CLI entry — implementation lives in dist/cli.js (built from src/cli.ts).
import { runCli } from '../dist/cli.js';

runCli(process.argv.slice(2)).catch((err) => {
  console.error(err instanceof Error ? (err.stack ?? err.message) : err);
  process.exitCode = 1;
});
