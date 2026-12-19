import { execFileSync, spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { createServer } from 'node:net';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { findMainTarget } from './cdp.ts';
import { runInjector } from './injector.ts';

export const getAppPath = (): string =>
  process.env.COPILOT_APP ??
  path.join(process.env.LOCALAPPDATA ?? '', 'Programs', 'GitHub Copilot', 'github.exe');

const sleep = (ms: number): Promise<void> =>
  new Promise((resolve) => {
    setTimeout(resolve, ms);
  });

export const isAppRunning = (): boolean => {
  try {
    const output = execFileSync(
      'tasklist',
      ['/FI', 'IMAGENAME eq github.exe', '/FO', 'CSV', '/NH'],
      { encoding: 'utf8', windowsHide: true },
    );
    return output.toLowerCase().includes('github.exe');
  } catch {
    return false;
  }
};

export const getFreePort = (): Promise<number> =>
  new Promise((resolve, reject) => {
    const server = createServer();
    server.once('error', reject);
    server.listen(0, '127.0.0.1', () => {
      const address = server.address();
      if (!address || typeof address === 'string') {
        server.close();
        reject(new Error('failed to allocate a local port'));
        return;
      }
      const port = address.port;
      server.close(() => resolve(port));
    });
  });

export const buildWebViewArgs = (existing: string | undefined, port: number): string =>
  [existing, `--remote-debugging-port=${port} --remote-allow-origins=http://127.0.0.1:${port}`]
    .filter(Boolean)
    .join(' ');

const waitForMainTarget = async (port: number, timeoutMs: number) => {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    try {
      const target = await findMainTarget(port);
      if (target) return target;
    } catch {
      // CDP endpoint is not ready yet
    }
    await sleep(300);
  }
  throw new Error(`timed out waiting for http://tauri.localhost (CDP port ${port})`);
};

const main = async (): Promise<void> => {
  const appPath = getAppPath();
  if (!existsSync(appPath)) {
    console.error(`[copilot-zh] app not found: ${appPath}`);
    process.exit(1);
  }
  if (isAppRunning()) {
    console.error('[copilot-zh] GitHub Copilot is already running. Exit it from the tray first.');
    process.exit(1);
  }

  const port = await getFreePort();
  const env: NodeJS.ProcessEnv = { ...process.env };
  env.WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS = buildWebViewArgs(
    env.WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS,
    port,
  );

  console.log(`[copilot-zh] starting ${appPath}`);
  console.log(`[copilot-zh] CDP port ${port}`);

  const child = spawn(appPath, [], {
    env,
    stdio: 'ignore',
    windowsHide: false,
  });

  if (!child.pid) {
    console.error('[copilot-zh] failed to start the app');
    process.exit(1);
  }

  const stop = (): void => {
    try {
      child.kill();
    } catch {
      // ignore
    }
    process.exit(0);
  };
  process.on('SIGINT', stop);
  process.on('SIGTERM', stop);

  try {
    const target = await waitForMainTarget(port, 30000);
    console.log(`[copilot-zh] target ${target.url}`);
    await runInjector({ port, appPid: child.pid });
  } catch (error) {
    console.error(`[copilot-zh] ${(error as Error).message}`);
    try {
      child.kill();
    } catch {
      // ignore
    }
    process.exit(1);
  }
};

const isMain =
  typeof process.argv[1] === 'string' &&
  import.meta.url === pathToFileURL(process.argv[1]).href;

if (isMain) {
  main().catch((error: unknown) => {
    console.error(error);
    process.exit(1);
  });
}
