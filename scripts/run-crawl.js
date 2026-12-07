import { initDatabase } from '../server/db.js';
import { runAutoCrawl, runHealthPatrol } from '../server/crawler.js';

const mode = process.argv[2] || 'crawl';
const db = initDatabase();

try {
  if (mode === 'health') {
    const res = await runHealthPatrol(db, { limit: 30 });
    console.log(JSON.stringify(res, null, 2));
  } else {
    const maxImport = Number(process.env.CRAWL_MAX_IMPORT || 8);
    const res = await runAutoCrawl(db, {
      triggerType: process.env.GITHUB_ACTIONS ? 'github_actions' : 'cli',
      maxImport
    });
    console.log(JSON.stringify(res, null, 2));
  }
  // Flush WAL into main SQLite file so git snapshots stay self-contained
  db.exec('PRAGMA wal_checkpoint(TRUNCATE);');
} finally {
  db.close();
}
