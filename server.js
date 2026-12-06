// LearnHub — learning management system: courses, lessons, progress, quizzes, certificates, paid enrolment via Paystack. Run: node server.js
const { createApp, openDb, USERS_SQL, mountAuth, seedUser, need, fail } = require('./lib/core');
const paystack = require('./lib/paystack');
const images = require('./images.json');

const db = openDb(__dirname, USERS_SQL + `
CREATE TABLE IF NOT EXISTS courses (id INTEGER PRIMARY KEY, instructor_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE, title TEXT NOT NULL,
  subtitle TEXT, description TEXT, category TEXT NOT NULL, level TEXT DEFAULT 'Beginner', price REAL NOT NULL DEFAULT 0, image TEXT,
  published INTEGER DEFAULT 0, created_at TEXT DEFAULT (datetime('now')));
CREATE TABLE IF NOT EXISTS lessons (id INTEGER PRIMARY KEY, course_id INTEGER NOT NULL REFERENCES courses(id) ON DELETE CASCADE, position INTEGER NOT NULL,
  title TEXT NOT NULL, content TEXT, video_url TEXT, minutes INTEGER DEFAULT 5, preview INTEGER DEFAULT 0);
CREATE TABLE IF NOT EXISTS questions (id INTEGER PRIMARY KEY, course_id INTEGER NOT NULL REFERENCES courses(id) ON DELETE CASCADE,
  question TEXT NOT NULL, options TEXT NOT NULL, answer INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS enrollments (user_id INTEGER REFERENCES users(id) ON DELETE CASCADE, course_id INTEGER REFERENCES courses(id) ON DELETE CASCADE,
  amount REAL DEFAULT 0, created_at TEXT DEFAULT (datetime('now')), PRIMARY KEY(user_id, course_id));
CREATE TABLE IF NOT EXISTS payments (reference TEXT PRIMARY KEY, user_id INTEGER NOT NULL, course_id INTEGER NOT NULL, amount REAL NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending', created_at TEXT DEFAULT (datetime('now')));
CREATE TABLE IF NOT EXISTS progress (user_id INTEGER REFERENCES users(id) ON DELETE CASCADE, lesson_id INTEGER REFERENCES lessons(id) ON DELETE CASCADE,
  completed_at TEXT DEFAULT (datetime('now')), PRIMARY KEY(user_id, lesson_id));
CREATE TABLE IF NOT EXISTS attempts (id INTEGER PRIMARY KEY, user_id INTEGER NOT NULL, course_id INTEGER NOT NULL, score INTEGER NOT NULL, total INTEGER NOT NULL,
  created_at TEXT DEFAULT (datetime('now')));
CREATE TABLE IF NOT EXISTS reviews (course_id INTEGER REFERENCES courses(id) ON DELETE CASCADE, user_id INTEGER REFERENCES users(id) ON DELETE CASCADE,
  rating INTEGER NOT NULL CHECK(rating BETWEEN 1 AND 5), comment TEXT, created_at TEXT DEFAULT (datetime('now')), PRIMARY KEY(course_id, user_id));
`);
const app = createApp({ dir: __dirname, name: 'LearnHub', port: 3006, images });
mountAuth(app, db, { roles: ['student', 'instructor'] });
const PASS = 70;

const COURSE = `SELECT c.*, u.name AS instructor, u.avatar AS instructor_avatar, u.bio AS instructor_bio,
  (SELECT COUNT(*) FROM lessons l WHERE l.course_id = c.id) AS lessons, (SELECT COALESCE(SUM(minutes),0) FROM lessons l WHERE l.course_id = c.id) AS minutes,
  (SELECT COUNT(*) FROM enrollments e WHERE e.course_id = c.id) AS students, (SELECT ROUND(AVG(rating),1) FROM reviews r WHERE r.course_id = c.id) AS rating
  FROM courses c JOIN users u ON u.id = c.instructor_id`;
const enrolled = (uid, cid) => !!(uid && db.get('SELECT 1 FROM enrollments WHERE user_id = ? AND course_id = ?', uid, cid));
const ownCourse = (req, id) => { const c = db.get('SELECT * FROM courses WHERE id = ?', id) || fail(404, 'Course not found'); if (c.instructor_id !== req.user.id) fail(403, 'Not your course'); return c; };
function status(uid, cid) {
  const total = db.get('SELECT COUNT(*) n FROM lessons WHERE course_id = ?', cid).n;
  const done = db.get('SELECT COUNT(*) n FROM progress p JOIN lessons l ON l.id = p.lesson_id WHERE p.user_id = ? AND l.course_id = ?', uid, cid).n;
  const best = db.get('SELECT MAX(score * 100 / total) s FROM attempts WHERE user_id = ? AND course_id = ?', uid, cid).s;
  const hasQuiz = db.get('SELECT COUNT(*) n FROM questions WHERE course_id = ?', cid).n > 0;
  return { total, done, percent: total ? Math.round((done / total) * 100) : 0, bestScore: best, hasQuiz, certified: total > 0 && done === total && (!hasQuiz || best >= PASS) };
}

// ----- catalogue -----
app.get('/courses', (req) => {
  const q = req.query; const w = ['c.published = 1']; const a = [];
  if (q.q) { w.push('(c.title LIKE ? OR c.subtitle LIKE ?)'); a.push(`%${q.q}%`, `%${q.q}%`); }
  if (q.category) { w.push('c.category = ?'); a.push(q.category); }
  if (q.level) { w.push('c.level = ?'); a.push(q.level); }
  if (q.price === 'free') w.push('c.price = 0'); if (q.price === 'paid') w.push('c.price > 0');
  return db.all(`${COURSE} WHERE ${w.join(' AND ')} ORDER BY ${q.sort === 'popular' ? 'students DESC' : q.sort === 'rating' ? 'rating DESC NULLS LAST' : 'c.id DESC'}`, ...a);
});
app.get('/categories', () => db.all('SELECT category name, COUNT(*) n FROM courses WHERE published = 1 GROUP BY category ORDER BY n DESC'));
app.get('/courses/:id', (req) => {
  const c = db.get(`${COURSE} WHERE c.id = ?`, req.params.id) || fail(404, 'Course not found');
  if (!c.published && c.instructor_id !== req.user?.id) fail(404, 'Course not found');
  c.curriculum = db.all('SELECT id, position, title, minutes, preview FROM lessons WHERE course_id = ? ORDER BY position', c.id);
  c.reviews = db.all('SELECT r.*, u.name FROM reviews r JOIN users u ON u.id = r.user_id WHERE course_id = ? ORDER BY created_at DESC LIMIT 20', c.id);
  c.enrolled = enrolled(req.user?.id, c.id) || c.instructor_id === req.user?.id;
  if (c.enrolled && req.user) c.status = status(req.user.id, c.id);
  return c;
});

// ----- enrol / pay -----
app.post('/courses/:id/enroll', app.auth(), async (req) => {
  const c = db.get('SELECT * FROM courses WHERE id = ? AND published = 1', req.params.id) || fail(404, 'Course not found');
  if (enrolled(req.user.id, c.id)) return { enrolled: true };
  if (c.price <= 0) { db.run('INSERT INTO enrollments (user_id, course_id) VALUES (?,?)', req.user.id, c.id); return app.created({ enrolled: true }); }
  const u = db.get('SELECT email FROM users WHERE id = ?', req.user.id); const ref = paystack.newReference('LH');
  const init = await paystack.initialize({ email: u.email, amount: c.price, reference: ref, callbackPath: '/api/paystack/callback', metadata: { course_id: c.id, user_id: req.user.id } });
  db.run('INSERT INTO payments (reference, user_id, course_id, amount) VALUES (?,?,?,?)', ref, req.user.id, c.id, c.price);
  return { authorization_url: init.authorization_url };
});
paystack.mount(app, {
  settle(ref, tx) {
    const p = db.get('SELECT * FROM payments WHERE reference = ?', ref); if (!p) return null;
    if (Number(tx.amount) !== Math.round(p.amount * 100)) { console.error('Amount mismatch', ref); return null; }
    db.tx(() => { db.run("UPDATE payments SET status = 'paid' WHERE reference = ?", ref); db.run('INSERT OR IGNORE INTO enrollments (user_id, course_id, amount) VALUES (?,?,?)', p.user_id, p.course_id, p.amount); });
    return '/learn/' + p.course_id;
  },
  fallback: (ref) => { const p = db.get('SELECT course_id FROM payments WHERE reference = ?', ref || ''); return p ? '/course/' + p.course_id : '/'; },
});

// ----- learning -----
function canLearn(req, cid) { const c = db.get('SELECT * FROM courses WHERE id = ?', cid) || fail(404, 'Course not found'); if (!enrolled(req.user.id, cid) && c.instructor_id !== req.user.id) fail(403, 'Enrol in this course first'); return c; }
app.get('/learn/:id', app.auth(), (req) => {
  const c = canLearn(req, req.params.id);
  const lessons = db.all(`SELECT l.*, (p.user_id IS NOT NULL) AS done FROM lessons l LEFT JOIN progress p ON p.lesson_id = l.id AND p.user_id = ? WHERE l.course_id = ? ORDER BY position`, req.user.id, c.id);
  return { course: { id: c.id, title: c.title }, lessons, status: status(req.user.id, c.id) };
});
app.get('/lessons/:id/preview', (req) => db.get('SELECT l.* FROM lessons l JOIN courses c ON c.id = l.course_id WHERE l.id = ? AND l.preview = 1 AND c.published = 1', req.params.id) || fail(404, 'Preview not available'));
app.post('/lessons/:id/complete', app.auth(), (req) => {
  const l = db.get('SELECT * FROM lessons WHERE id = ?', req.params.id) || fail(404, 'Lesson not found'); canLearn(req, l.course_id);
  if (req.body.done === false) db.run('DELETE FROM progress WHERE user_id = ? AND lesson_id = ?', req.user.id, l.id);
  else db.run('INSERT OR IGNORE INTO progress (user_id, lesson_id) VALUES (?,?)', req.user.id, l.id);
  return status(req.user.id, l.course_id);
});
app.get('/courses/:id/quiz', app.auth(), (req) => { canLearn(req, req.params.id); return db.all('SELECT id, question, options FROM questions WHERE course_id = ? ORDER BY id', req.params.id).map((q) => ({ ...q, options: JSON.parse(q.options) })); });
app.post('/courses/:id/quiz', app.auth(), (req) => {
  canLearn(req, req.params.id); const qs = db.all('SELECT * FROM questions WHERE course_id = ?', req.params.id); if (!qs.length) fail(400, 'This course has no quiz');
  const answers = req.body.answers || {}; const results = qs.map((q) => ({ id: q.id, correct: Number(answers[q.id]) === q.answer, answer: q.answer }));
  const score = results.filter((r) => r.correct).length;
  db.run('INSERT INTO attempts (user_id, course_id, score, total) VALUES (?,?,?,?)', req.user.id, req.params.id, score, qs.length);
  return { score, total: qs.length, percent: Math.round((score / qs.length) * 100), passed: (score / qs.length) * 100 >= PASS, results, status: status(req.user.id, req.params.id) };
});
app.get('/my/courses', app.auth(), (req) => db.all(`${COURSE} JOIN enrollments e ON e.course_id = c.id WHERE e.user_id = ? ORDER BY e.created_at DESC`, req.user.id).map((c) => ({ ...c, status: status(req.user.id, c.id) })));
app.get('/certificate/:id', app.auth(), (req) => {
  const s = status(req.user.id, req.params.id); if (!s.certified) fail(403, 'Finish all lessons and pass the quiz to get your certificate');
  const c = db.get(COURSE + ' WHERE c.id = ?', req.params.id); const u = db.get('SELECT name FROM users WHERE id = ?', req.user.id);
  const last = db.get('SELECT MAX(completed_at) d FROM progress p JOIN lessons l ON l.id = p.lesson_id WHERE p.user_id = ? AND l.course_id = ?', req.user.id, c.id).d;
  return { student: u.name, course: c.title, instructor: c.instructor, date: last, score: s.bestScore, id: `LH-${c.id}-${req.user.id}-${String(last).replace(/\D/g, '').slice(0, 8)}` };
});
app.post('/courses/:id/reviews', app.auth(), (req) => {
  if (!enrolled(req.user.id, req.params.id)) fail(403, 'Only enrolled students can review');
  const r = parseInt(req.body.rating, 10); if (!(r >= 1 && r <= 5)) fail(400, 'Rating must be 1–5');
  db.run('INSERT INTO reviews (course_id, user_id, rating, comment) VALUES (?,?,?,?) ON CONFLICT DO UPDATE SET rating = excluded.rating, comment = excluded.comment', req.params.id, req.user.id, r, req.body.comment || '');
  return app.created({ ok: true });
});

// ----- instructor -----
const I = app.auth('instructor');
app.get('/teach/courses', I, (req) => db.all(`${COURSE} WHERE c.instructor_id = ? ORDER BY c.id DESC`, req.user.id).map((c) => ({ ...c,
  revenue: db.get('SELECT COALESCE(SUM(amount),0) n FROM enrollments WHERE course_id = ?', c.id).n })));
app.post('/teach/courses', I, (req) => {
  const b = req.body; need(b, ['title', 'category']); const price = Math.max(0, Number(b.price) || 0);
  const r = db.run('INSERT INTO courses (instructor_id, title, subtitle, description, category, level, price, image) VALUES (?,?,?,?,?,?,?,?)',
    req.user.id, b.title, b.subtitle || '', b.description || '', b.category, b.level || 'Beginner', price, b.image ? app.saveUpload(b.image) : '/img/c-laptop.jpg');
  return app.created({ id: Number(r.lastInsertRowid) });
});
app.put('/teach/courses/:id', I, (req) => {
  const c = ownCourse(req, req.params.id); const b = req.body;
  if (b.published && !db.get('SELECT 1 FROM lessons WHERE course_id = ?', c.id)) fail(400, 'Add at least one lesson before publishing');
  db.run('UPDATE courses SET title=?, subtitle=?, description=?, category=?, level=?, price=?, image=?, published=? WHERE id=?',
    b.title ?? c.title, b.subtitle ?? c.subtitle, b.description ?? c.description, b.category ?? c.category, b.level ?? c.level,
    b.price !== undefined ? Math.max(0, Number(b.price) || 0) : c.price, b.image ? app.saveUpload(b.image) : c.image, b.published !== undefined ? (b.published ? 1 : 0) : c.published, c.id);
  return { ok: true };
});
app.del('/teach/courses/:id', I, (req) => { ownCourse(req, req.params.id); db.run('DELETE FROM courses WHERE id = ?', req.params.id); return { ok: true }; });
app.get('/teach/courses/:id', I, (req) => { const c = ownCourse(req, req.params.id); return { ...c,
  lessons: db.all('SELECT * FROM lessons WHERE course_id = ? ORDER BY position', c.id),
  questions: db.all('SELECT * FROM questions WHERE course_id = ?', c.id).map((q) => ({ ...q, options: JSON.parse(q.options) })),
  students: db.all('SELECT u.id, u.name, u.email, e.created_at FROM enrollments e JOIN users u ON u.id = e.user_id WHERE e.course_id = ?', c.id).map((s) => ({ ...s, ...status(s.id, c.id) })) }; });
app.post('/teach/courses/:id/lessons', I, (req) => {
  const c = ownCourse(req, req.params.id); need(req.body, ['title']);
  const pos = db.get('SELECT COALESCE(MAX(position),0)+1 p FROM lessons WHERE course_id = ?', c.id).p;
  db.run('INSERT INTO lessons (course_id, position, title, content, video_url, minutes, preview) VALUES (?,?,?,?,?,?,?)', c.id, pos, req.body.title, req.body.content || '', req.body.video_url || '', parseInt(req.body.minutes, 10) || 5, req.body.preview ? 1 : 0);
  return app.created({ ok: true });
});
app.put('/teach/lessons/:id', I, (req) => {
  const l = db.get('SELECT * FROM lessons WHERE id = ?', req.params.id) || fail(404, 'Lesson not found'); ownCourse(req, l.course_id); const b = req.body;
  if (b.move) { const other = db.get(`SELECT * FROM lessons WHERE course_id = ? AND position ${b.move < 0 ? '<' : '>'} ? ORDER BY position ${b.move < 0 ? 'DESC' : 'ASC'} LIMIT 1`, l.course_id, l.position);
    if (other) db.tx(() => { db.run('UPDATE lessons SET position = ? WHERE id = ?', other.position, l.id); db.run('UPDATE lessons SET position = ? WHERE id = ?', l.position, other.id); }); return { ok: true }; }
  db.run('UPDATE lessons SET title=?, content=?, video_url=?, minutes=?, preview=? WHERE id=?', b.title ?? l.title, b.content ?? l.content, b.video_url ?? l.video_url, parseInt(b.minutes ?? l.minutes, 10) || 5, b.preview ? 1 : 0, l.id);
  return { ok: true };
});
app.del('/teach/lessons/:id', I, (req) => { const l = db.get('SELECT * FROM lessons WHERE id = ?', req.params.id) || fail(404, 'Lesson not found'); ownCourse(req, l.course_id); db.run('DELETE FROM lessons WHERE id = ?', l.id); return { ok: true }; });
app.post('/teach/courses/:id/questions', I, (req) => {
  ownCourse(req, req.params.id); need(req.body, ['question']);
  const options = (req.body.options || []).map((o) => String(o).trim()).filter(Boolean); if (options.length < 2) fail(400, 'Give at least two options');
  const answer = parseInt(req.body.answer, 10); if (!(answer >= 0 && answer < options.length)) fail(400, 'Pick the correct option');
  db.run('INSERT INTO questions (course_id, question, options, answer) VALUES (?,?,?,?)', req.params.id, req.body.question, JSON.stringify(options), answer);
  return app.created({ ok: true });
});
app.del('/teach/questions/:id', I, (req) => { const q = db.get('SELECT * FROM questions WHERE id = ?', req.params.id) || fail(404, 'Not found'); ownCourse(req, q.course_id); db.run('DELETE FROM questions WHERE id = ?', q.id); return { ok: true }; });

// ----- seed -----
if (db.fresh) db.tx(() => {
  const t1 = seedUser(db, 'Kwesi Ampofo', 'instructor@learnhub.test', 'password', 'instructor', { avatar: '/img/inst-1.jpg', bio: 'ICT and cybersecurity practitioner. Teaches ISO 27001 and secure web development.' });
  const t2 = seedUser(db, 'Afia Boakye', 'afia@learnhub.test', 'password', 'instructor', { avatar: '/img/inst-2.jpg', bio: 'Front-end engineer and UI designer.' });
  const st = seedUser(db, 'Mawuli Agbeko', 'student@learnhub.test', 'password', 'student');
  const C = [
    [t1, 'ISO 27001 Foundations', 'Build an information security management system step by step', 'Learn what ISO/IEC 27001:2022 requires, how to run a risk assessment and how to prepare for certification.', 'Cybersecurity', 'Beginner', 0, 'c-pencil',
      [['What is an ISMS?', 'An information security management system (ISMS) is a set of policies and processes for managing risk to information.\n\nIn this lesson:\n- Confidentiality, integrity and availability\n- Why management commitment matters\n- How ISO 27001 is structured (clauses 4–10 and Annex A)', 8, 1],
        ['Scope and context', 'Define the scope of your ISMS: which locations, systems and teams are included. List interested parties and their requirements.', 10, 0],
        ['Risk assessment', 'Identify assets, threats and vulnerabilities. Score likelihood × impact, then decide to treat, transfer, avoid or accept each risk.', 14, 0],
        ['Annex A controls', 'The 2022 version groups 93 controls into four themes: organizational, people, physical and technological.', 12, 0],
        ['Audits and certification', 'Stage 1 reviews documentation; stage 2 checks the controls work in practice. Plan internal audits and a management review first.', 9, 0]],
      [['How many controls are in ISO 27001:2022 Annex A?', ['114', '93', '50', '27'], 1], ['Which is NOT a risk treatment option?', ['Accept', 'Transfer', 'Ignore', 'Avoid'], 2], ['What does the "I" in CIA stand for?', ['Identity', 'Integrity', 'Inspection', 'Internet'], 1]]],
    [t2, 'Modern Web Development', 'HTML, CSS and JavaScript from zero to your first site', 'Build responsive pages, style them with modern CSS and add interactivity with JavaScript.', 'Development', 'Beginner', 250, 'c-macbook',
      [['How the web works', 'Browsers request pages from servers over HTTP. HTML gives structure, CSS gives style, JavaScript gives behaviour.', 7, 1],
        ['Semantic HTML', 'Use header, nav, main, article and footer so pages are accessible and easy to read.', 12, 0], ['Layouts with Flexbox and Grid', 'Flexbox for one direction, Grid for two. Most layouts combine both.', 18, 0],
        ['JavaScript basics', 'Variables, functions, arrays and the DOM. Make a button that changes text when clicked.', 20, 0]],
      [['Which tag holds the main content?', ['<section>', '<main>', '<div>', '<body>'], 1], ['Which CSS layout is best for two-dimensional grids?', ['Float', 'Flexbox', 'Grid', 'Table'], 2]]],
    [t1, 'Network Security Essentials', 'Firewalls, VPNs, monitoring and incident response', 'Protect networks with layered defences and learn how to detect and respond to attacks.', 'Cybersecurity', 'Intermediate', 400, 'c-headphones',
      [['Defence in depth', 'No single control is enough. Layer perimeter, network, host, application and data controls.', 11, 1], ['Firewalls and segmentation', 'Separate networks by trust level (ISO 27033). Allow only the traffic you need.', 15, 0], ['Logging and SIEM', 'Collect logs centrally, write detection rules and triage alerts.', 16, 0]],
      [['What does segmentation reduce?', ['Bandwidth', 'Blast radius of an attack', 'Latency', 'Cost'], 1]]],
    [t2, 'UI Design with Figma', 'Design clean interfaces and hand them off to developers', 'Frames, auto layout, components, prototyping and developer handoff.', 'Design', 'Beginner', 150, 'c-meeting',
      [['Frames and auto layout', 'Frames hold your screens. Auto layout makes them resize like real code.', 12, 1], ['Components and variants', 'Build a button once and reuse it everywhere.', 14, 0], ['Prototyping', 'Link screens with interactions and test the flow.', 10, 0]], []],
    [t1, 'Python for Beginners', 'Write your first scripts and automate boring tasks', 'Variables, loops, functions and files — then automate a real task.', 'Development', 'Beginner', 0, 'c-person-laptop',
      [['Installing Python', 'Download Python from python.org and run your first print("Hello").', 6, 1], ['Variables and types', 'Numbers, strings, lists and dictionaries.', 12, 0], ['Loops and functions', 'Repeat work with for-loops and package logic into functions.', 15, 0]],
      [['Which keyword defines a function?', ['func', 'def', 'function', 'fn'], 1]]],
  ];
  const ids = [];
  for (const [inst, title, sub, desc, cat, lvl, price, img, lessons, qs] of C) {
    const cid = db.run('INSERT INTO courses (instructor_id, title, subtitle, description, category, level, price, image, published) VALUES (?,?,?,?,?,?,?,?,1)', inst, title, sub, desc, cat, lvl, price, `/img/${img}.jpg`).lastInsertRowid;
    lessons.forEach(([t, c, m, p], i) => db.run('INSERT INTO lessons (course_id, position, title, content, minutes, preview) VALUES (?,?,?,?,?,?)', cid, i + 1, t, c, m, p));
    for (const [q, o, a] of qs) db.run('INSERT INTO questions (course_id, question, options, answer) VALUES (?,?,?,?)', cid, q, JSON.stringify(o), a);
    ids.push(cid);
  }
  db.run('INSERT INTO enrollments (user_id, course_id) VALUES (?,?)', st, ids[0]);
  for (const l of db.all('SELECT id FROM lessons WHERE course_id = ? AND position <= 2', ids[0])) db.run('INSERT INTO progress (user_id, lesson_id) VALUES (?,?)', st, l.id);
  db.run('INSERT INTO reviews (course_id, user_id, rating, comment) VALUES (?,?,5,?)', ids[0], st, 'Clear and practical. The risk assessment lesson was excellent.');
});

app.listen();
