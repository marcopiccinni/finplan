// Build a database with FAKE demo data.
// Usage: node scripts/seed-demo.js [output.db]   (default: ../examples/finance.example.db)
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const here = path.dirname(fileURLToPath(import.meta.url));
const out = path.resolve(process.argv[2] || path.join(here, '..', '..', 'examples', 'finance.example.db'));
fs.mkdirSync(path.dirname(out), { recursive: true });
for (const suffix of ['', '-wal', '-shm', '-journal']) fs.rmSync(out + suffix, { force: true });
process.env.DB_PATH = out;

const { default: db } = await import('../db.js');
const { seedDemo } = await import('../demoSeed.js');
seedDemo(db);
db.exec('VACUUM');
db.close();
console.log(`Demo database written to ${out}`);
