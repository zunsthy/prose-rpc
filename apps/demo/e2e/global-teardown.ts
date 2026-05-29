export default async function globalTeardown(): Promise<void> {
  const child = globalThis.__MCP_REMOTE_PROC__;
  if (!child) return;
  await new Promise<void>((resolve) => {
    let done = false;
    const finish = (): void => {
      if (done) return;
      done = true;
      resolve();
    };
    child.once('exit', finish);
    try {
      child.kill('SIGTERM');
    } catch {
      finish();
    }
    setTimeout(() => {
      try {
        child.kill('SIGKILL');
      } catch {
        /* ignore */
      }
      finish();
    }, 3000);
  });
  globalThis.__MCP_REMOTE_PROC__ = undefined;
}
