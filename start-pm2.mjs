import { app } from './dist/arecofix/server/server.mjs';

const port = Number(process.env.PORT) || 4000;
const server = app();

server.listen(port, () => {
  console.log('[pm2-bootstrap] Node Express server listening on http://localhost:' + port);
});
