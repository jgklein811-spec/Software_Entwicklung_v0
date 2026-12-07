// Persistence: all data lives in memory and is saved to data/db.json.
//
// Problems this file deals with:
// - A crash or power cut in the middle of writing must not destroy the file.
//   We write a temporary file first and then rename it (rename is atomic),
//   and we keep the previous version as db.json.bak.
// - 50 guests booking at the same moment must not cause 50 slow file writes.
//   Changes made in the same instant are saved together in one write ("coalescing"),
//   and every request still waits until its change is really on disk before answering.
// - A damaged file is never silently overwritten: it is renamed to db.corrupt-<time>.json.

import fs from 'node:fs';
import path from 'node:path';

export const SCHEMA_VERSION = 1;

function emptyData() {
  return { schemaVersion: SCHEMA_VERSION, reservations: [], orders: [], idempotency: {}, staff: [] };
}

function tryParse(file) {
  try {
    if (!fs.existsSync(file)) return { missing: true };
    const data = JSON.parse(fs.readFileSync(file, 'utf8'));
    if (!data || !Array.isArray(data.reservations) || !Array.isArray(data.orders)) {
      return { error: new Error('unexpected structure') };
    }
    return { data };
  } catch (error) {
    return { error };
  }
}

function isProcessAlive(pid) {
  try {
    process.kill(pid, 0); // signal 0 = only check whether the process exists
    return true;
  } catch (err) {
    return err.code === 'EPERM';
  }
}

// Two copies of the app writing the same file would overwrite each other's bookings.
// A small lock file with the process ID prevents that. A lock left behind by a
// crashed process is detected and taken over.
function acquireLock(lockFile, dataDir) {
  try {
    fs.writeFileSync(lockFile, String(process.pid), { flag: 'wx' });
    return;
  } catch (err) {
    if (err.code !== 'EEXIST') throw err;
  }
  const pid = Number(fs.readFileSync(lockFile, 'utf8').trim());
  if (pid && pid !== process.pid && isProcessAlive(pid)) {
    throw new Error(`Another copy of the app (process ${pid}) is already using the data folder ${dataDir}.\n` +
      'Stop it first (Ctrl+C in its window), or start this copy with another folder: --data ./other-folder');
  }
  fs.writeFileSync(lockFile, String(process.pid));
}

export function createStore(dataDir, { log = console } = {}) {
  fs.mkdirSync(dataDir, { recursive: true });
  const file = path.join(dataDir, 'db.json');
  const tmp = file + '.tmp';
  const bak = file + '.bak';
  const lockFile = path.join(dataDir, 'server.lock');
  acquireLock(lockFile, dataDir);

  let data = null;
  const main = tryParse(file);
  if (main.data) {
    data = main.data;
  } else {
    if (main.error) {
      const target = path.join(dataDir, `db.corrupt-${Date.now()}.json`);
      fs.renameSync(file, target);
      log.error(`[store] ${file} could not be read (${main.error.message}). Moved it to ${target}.`);
    }
    // Recover from a crash between the two renames, or fall back to the backup.
    for (const candidate of [tmp, bak]) {
      const r = tryParse(candidate);
      if (r.data) {
        data = r.data;
        log.warn(`[store] Recovered data from ${path.basename(candidate)}.`);
        break;
      }
    }
    if (!data) data = emptyData();
  }
  data.idempotency = data.idempotency || {};
  data.staff = data.staff || [];

  function writeNow() {
    const json = JSON.stringify(data);
    const fd = fs.openSync(tmp, 'w');
    try {
      fs.writeSync(fd, json);
      fs.fsyncSync(fd); // make sure the bytes are really on disk before we rename
    } finally {
      fs.closeSync(fd);
    }
    if (fs.existsSync(file)) {
      try { fs.copyFileSync(file, bak); } catch (err) { log.warn(`[store] Could not update backup: ${err.message}`); }
    }
    try {
      fs.renameSync(tmp, file);
    } catch (err) {
      // Some Windows virus scanners briefly lock files; fall back to a direct write.
      fs.writeFileSync(file, json);
      try { fs.unlinkSync(tmp); } catch { /* ignore */ }
    }
  }

  let pending = null;
  // Returns a promise that resolves once all changes made so far are on disk.
  function save() {
    if (!pending) {
      pending = new Promise((resolve, reject) => {
        setImmediate(() => {
          pending = null;
          try { writeNow(); resolve(); } catch (err) { reject(err); }
        });
      });
    }
    return pending;
  }

  function releaseLock() {
    try {
      if (fs.readFileSync(lockFile, 'utf8').trim() === String(process.pid)) fs.unlinkSync(lockFile);
    } catch { /* already gone */ }
  }

  return {
    get data() { return data; },
    file,
    save,
    saveSync: writeNow,
    releaseLock
  };
}
