/**
 * deploy/pm2/ecosystem.config.cjs — Node.js Core Service Azrya Batik.
 * ARC-02 = PM2 + uvicorn. Tidak ada secret di file ini: DATABASE_URL/JWT/REDIS/S3
 * dibaca dari backend/.env (chmod 600) oleh dotenv saat proses start.
 */
module.exports = {
  apps: [
    {
      name: 'azrya-backend',
      cwd: '/opt/azrya/backend',
      script: 'src/server.js',
      instances: 1,
      exec_mode: 'fork',
      autorestart: true,
      max_memory_restart: '350M',
      time: true,
      // Hanya nilai non-rahasia; kredensial tetap di .env.
      env: {
        NODE_ENV: 'production',
        PORT: '4000',
      },
      out_file: '/var/log/azrya/backend.out.log',
      error_file: '/var/log/azrya/backend.err.log',
    },
  ],
};
