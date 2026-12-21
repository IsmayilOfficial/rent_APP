const { PORT, HOST } = require('./backend/src/config');
const { createApp } = require('./backend/src/app');

const { app } = createApp();

const server = app.listen(PORT, HOST, () => {
  console.log(`RentIt server listening on http://${HOST}:${PORT}`);
});

function shutdown(signal) {
  console.log(`Received ${signal}, shutting down RentIt server...`);
  server.close(() => {
    process.exit(0);
  });
}

process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));
