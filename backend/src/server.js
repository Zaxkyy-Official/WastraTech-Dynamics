const env = require('./config/env');
const { checkHealth } = require('./config/db');
const app = require('./app');

async function bootstrap() {
  try {
    const dbHealth = await checkHealth();
    console.log(`[Azrya Batik API] Terhubung ke ${dbHealth.engine} (${dbHealth.dbClient})`);
  } catch (err) {
    console.error('[Azrya Batik API] Peringatan koneksi database awal:', err.message);
  }

  app.listen(env.port, () => {
    console.log(`[Azrya Batik API] Berjalan di http://localhost:${env.port}/api/v1`);
    console.log(`[Azrya Batik API] Swagger Docs: http://localhost:${env.port}/api/v1/docs`);
  });
}

bootstrap();
