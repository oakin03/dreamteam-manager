// Before a setup build: copies the Daily Quiz answers learned on this computer into
// src/main/assets/quiz-bank.json, so a fresh install already knows them.
// Only the question, its options and the answer are bundled (no per-computer counters or times),
// and the file is written only when an answer is new or changed, so a setup without new
// answers leaves it untouched.
const fs = require('fs');
const path = require('path');

const bundledFile = path.join(__dirname, '..', 'src', 'main', 'assets', 'quiz-bank.json');
const learnedFile = path.join(process.env.APPDATA || '', 'dreamteam-manager', 'DreamTeamAutomator', 'quiz-bank.json');
const read = file => { try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch { return null; } };
const slim = qs => Object.fromEntries(Object.keys(qs).sort().map(k => [k, { question: qs[k].question, options: qs[k].options, answerText: qs[k].answerText }]));

const old = read(bundledFile);
const bundled = old?.questions || {};
const raw = read(learnedFile);
const learned = (raw?.value || raw)?.questions || {};
const questions = slim({ ...bundled, ...learned });
const total = Object.keys(questions).length;
if (JSON.stringify(slim(bundled)) === JSON.stringify(questions) && !Object.values(bundled).some(q => 'seen' in q || 'learnedAt' in q)) {
  console.log(`[quiz-bundle] ${total} question(s), nothing new · file unchanged.`);
} else {
  fs.writeFileSync(bundledFile, JSON.stringify({ version: 1, updatedAt: new Date().toISOString(), questions }, null, 2) + '\n');
  console.log(`[quiz-bundle] ${total} question(s) in the bundled bank (${Object.keys(learned).length} learned here) · file updated.`);
}
