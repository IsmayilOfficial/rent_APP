const fs = require('fs');
const http = require('http');
const net = require('net');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');

const REPO_ROOT = path.resolve(__dirname, '../../..');

function getFreePort() {
  return new Promise((resolve, reject) => {
    const srv = net.createServer();
    srv.unref();
    srv.on('error', reject);
    srv.listen(0, '127.0.0.1', () => {
      const { port } = srv.address();
      srv.close(() => resolve(port));
    });
  });
}

function waitForReady(baseUrl, timeoutMs = 10000) {
  const deadline = Date.now() + timeoutMs;
  return new Promise((resolve, reject) => {
    const attempt = () => {
      const req = http.get(`${baseUrl}/api/auth/session`, (res) => {
        res.resume();
        if (res.statusCode === 200) {
          resolve();
          return;
        }
        retry();
      });
      req.on('error', retry);
      req.setTimeout(1000, () => {
        req.destroy();
        retry();
      });
    };

    const retry = () => {
      if (Date.now() > deadline) {
        reject(new Error(`Timed out waiting for RentIt test server at ${baseUrl}`));
        return;
      }
      setTimeout(attempt, 80);
    };

    attempt();
  });
}

async function startIsolatedServer() {
  if (process.env.RENTIT_URL) {
    return {
      baseUrl: process.env.RENTIT_URL.replace(/\/$/, ''),
      stop: async () => {},
    };
  }

  const port = await getFreePort();
  const tempDataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'rentit-at-'));
  const baseUrl = `http://127.0.0.1:${port}`;
  let stderr = '';

  const child = spawn(process.execPath, [path.join(REPO_ROOT, 'server.js')], {
    cwd: REPO_ROOT,
    env: {
      ...process.env,
      PORT: String(port),
      RENTIT_DATA_DIR: tempDataDir,
    },
    stdio: ['ignore', 'ignore', 'pipe'],
  });

  child.stderr.on('data', (chunk) => {
    stderr += chunk.toString();
  });

  try {
    await waitForReady(baseUrl);
  } catch (err) {
    child.kill('SIGTERM');
    fs.rmSync(tempDataDir, { recursive: true, force: true });
    throw new Error(`${err.message}${stderr ? `\nServer stderr: ${stderr}` : ''}`);
  }

  const stop = async () => {
    await new Promise((resolve) => {
      if (child.killed || child.exitCode !== null) {
        resolve();
        return;
      }
      const timer = setTimeout(() => {
        child.kill('SIGKILL');
        resolve();
      }, 2000);
      child.once('exit', () => {
        clearTimeout(timer);
        resolve();
      });
      child.kill('SIGTERM');
    });
    fs.rmSync(tempDataDir, { recursive: true, force: true });
  };

  return { baseUrl, stop };
}

module.exports = { startIsolatedServer };
