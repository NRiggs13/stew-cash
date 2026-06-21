const fs = require('fs');
const path = require('path');

// All data lives in this one JSON file. NOTE: on most free hosting tiers
// (Render free, Railway without a volume) this file gets wiped whenever
// the app redeploys or restarts. Set DATA_DIR to a mounted persistent
// volume's path to survive restarts. See README for details.
const DATA_DIR = process.env.DATA_DIR || __dirname;
const DATA_FILE = path.join(DATA_DIR, 'data.json');

function defaultData() {
  return { lines: [], bets: [], nextLineId: 1, nextBetId: 1 };
}

function load() {
  if (!fs.existsSync(DATA_FILE)) {
    const fresh = defaultData();
    save(fresh);
    return fresh;
  }
  try {
    return JSON.parse(fs.readFileSync(DATA_FILE, 'utf8'));
  } catch (e) {
    console.error('data.json was corrupt, starting fresh:', e.message);
    const fresh = defaultData();
    save(fresh);
    return fresh;
  }
}

function save(data) {
  const tmpFile = DATA_FILE + '.tmp';
  fs.writeFileSync(tmpFile, JSON.stringify(data, null, 2));
  fs.renameSync(tmpFile, DATA_FILE);
}

// In-memory copy, persisted to disk after every mutation.
let data = load();

function getAll() {
  return data;
}

function persist() {
  save(data);
}

module.exports = { getAll, persist };
