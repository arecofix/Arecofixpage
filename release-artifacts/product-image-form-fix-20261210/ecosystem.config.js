module.exports = {
  apps: [
    {
      name: 'arecofix-frontend',
      script: './start-pm2.mjs',
      exec_mode: 'fork',
      watch: false,
      env: {
        NODE_ENV: 'production',
        PORT: 4000,
        PM2_RUN: 'true'
      }
    }
  ]
};
