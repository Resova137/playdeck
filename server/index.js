import { createApp } from './app.js';
import { startAutoScheduler } from './crawler.js';

const PORT = Number(process.env.PORT || 3456);
const HOST = process.env.HOST || '0.0.0.0';

const app = createApp();
startAutoScheduler(app.locals.db);

app.listen(PORT, HOST, () => {
  console.log(`PlayDeck server listening on http://${HOST}:${PORT}`);
});
