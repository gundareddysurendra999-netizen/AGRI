import { loadConfig } from './config.js';
import { createApp } from './app.js';
import { initDatabase, DB_FILE_PATH } from './db/database.js';

let config;
try {
  config = loadConfig();
} catch (err) {
  console.error(`❌ ${err.message}`);
  process.exit(1);
}

const app = createApp(config);

initDatabase({
  seedDemo: config.isDemoMode,
  seedVillages: true,
  demoPassword: config.demoUserPassword
})
  .then(() => {
    app.listen(config.port, () => {
      console.log(`🌱 AgriNova Master REST API running on http://localhost:${config.port} [mode=${config.appMode}]`);
      console.log(`🗄️  SQLite Database active at: ${DB_FILE_PATH}`);
    });
  })
  .catch((err) => {
    console.error('❌ Failed to initialize SQLite database:', err);
    process.exit(1);
  });
