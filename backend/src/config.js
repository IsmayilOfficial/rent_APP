const path = require('path');

const REPO_ROOT = path.resolve(__dirname, '../..');

function resolveDataPaths(env = process.env) {
  const dataDir = env.RENTIT_DATA_DIR
    ? path.resolve(env.RENTIT_DATA_DIR)
    : path.resolve(REPO_ROOT, 'data');
  const dbFile = path.resolve(dataDir, 'rentit-db.json');

  if (!dbFile.startsWith(dataDir + path.sep)) {
    throw new Error('Invalid database file path');
  }

  return { dataDir, dbFile };
}

module.exports = {
  REPO_ROOT,
  PORT: Number(process.env.PORT) || 3000,
  HOST: process.env.HOST || '0.0.0.0',
  DIST_DIR: path.resolve(REPO_ROOT, 'dist'),
  BODY_LIMIT: '1mb',
  SESSION_COOKIE: 'rentit_session',
  SESSION_TTL_MS: 7 * 24 * 60 * 60 * 1000,
  ALLOW_ROLE_SWITCH: process.env.ALLOW_ROLE_SWITCH !== 'false',
  resolveDataPaths,
};
