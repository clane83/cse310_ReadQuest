const fs = require("fs");
const path = require("path");

const sectionFiles = {
  "logins.json": ["parents", "students", "admins"],
  "stories.json": ["passages", "topics", "reading_levels"],
  "progress.json": ["reading_sessions", "quiz_attempts", "parent_controls", "book_reports"],
  "rewards.json": ["game_levels", "badges", "student_badges", "rewards", "earned_rewards"]
};

function createJsonStore({ dbPath, defaultDb }) {
  const dataDir = path.dirname(dbPath);

  function sectionPath(fileName) {
    return path.join(dataDir, fileName);
  }

  function splitDb(db) {
    const defaults = defaultDb();
    for (const [fileName, keys] of Object.entries(sectionFiles)) {
      const section = {};
      for (const key of keys) section[key] = db[key] || defaults[key] || [];
      fs.writeFileSync(sectionPath(fileName), JSON.stringify(section, null, 2));
    }
  }

  function ensureDb() {
    if (!fs.existsSync(dataDir)) fs.mkdirSync(dataDir, { recursive: true });
    const hasSplitFiles = Object.keys(sectionFiles).some((fileName) => fs.existsSync(sectionPath(fileName)));
    if (!hasSplitFiles) {
      const db = fs.existsSync(dbPath) ? JSON.parse(fs.readFileSync(dbPath, "utf8")) : defaultDb();
      splitDb({ ...defaultDb(), ...db });
    }
  }

  function readDb() {
    ensureDb();
    const db = defaultDb();
    for (const [fileName, keys] of Object.entries(sectionFiles)) {
      const filePath = sectionPath(fileName);
      const section = fs.existsSync(filePath) ? JSON.parse(fs.readFileSync(filePath, "utf8")) : {};
      for (const key of keys) db[key] = section[key] || db[key] || [];
    }
    for (const [key, value] of Object.entries(db)) {
      if (!Array.isArray(value)) continue;
      db[key] = value;
    }
    return db;
  }

  function writeDb(db) {
    if (!fs.existsSync(dataDir)) fs.mkdirSync(dataDir, { recursive: true });
    splitDb({ ...defaultDb(), ...db });
  }

  return { readDb, writeDb };
}

module.exports = { createJsonStore };
