const { api, html, toast, modal, money, date, formData, fileToDataUrl, authView, actions, shell, requireUser } = UI;
const priceTag = (p) => (p > 0 ? html`<span class="price"><sup>GH₵</sup>${Number(p).toFixed(2)}</span>` : html`<span class="price free">Free</span>`);
const stars = (r) => (r ? html`<span class="rate">${Number(r).toFixed(1)} <b>★</b></span>` : html`<span class="rate muted">New</span>`);
const hrs = (m) => (m >= 60 ? `${Math.floor(m / 60)} hr ${m % 60} min` : `${m} min`);
const ICON = {
  lessons: '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="5" width="18" height="14" rx="2"/><path d="m10 9 5 3-5 3z"/></svg>',
  clock: '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></svg>',
  arrow: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><path d="M7 17 17 7M8 7h9v9"/></svg>',
};
const card = (c) => html`<a class="ccard" href="#/course/${c.id}">
  <div class="ccard__img"><img loading="lazy" src="${c.image}" alt=""><span class="ccard__tag">${c.category}</span></div>
  <div class="ccard__row"><strong class="ccard__title">${c.title}</strong>${priceTag(c.price)}</div>
  <div class="ccard__row ccard__by">${UI.avatar({ name: c.instructor, avatar: c.instructor_avatar }, 26)}<span>${c.instructor}</span>${stars(c.rating)}</div>
  <div class="ccard__row ccard__meta"><span>${UI.raw(ICON.lessons)} ${c.lessons} Lesson${c.lessons === 1 ? '' : 's'}</span><span>${UI.raw(ICON.clock)} ${hrs(c.minutes)}</span><span class="ccard__go" aria-hidden="true">${UI.raw(ICON.arrow)}</span></div>
  ${c.status ? html`<div class="bar"><i style="width:${c.status.percent}%"></i></div><span class="small muted">${c.status.percent}% complete</span>` : ''}</a>`;

// Semicircle gauge made of tick marks, coloured by each category's share.
const GAUGE_COLORS = ['#1f3ddb', '#93a7f5', '#5b7cf0', '#3aa6e0', '#b9c6fb', '#2b2f8f'];
function gauge(cats) {
  const total = cats.reduce((s, c) => s + c.n, 0) || 1, N = 46; let k = 0; const ticks = [];
  cats.forEach((c, ci) => { const n = Math.max(1, Math.round((c.n / total) * N)); for (let j = 0; j < n && k < N; j++, k++) ticks.push(GAUGE_COLORS[ci % GAUGE_COLORS.length]); });
  while (ticks.length < N) ticks.push(GAUGE_COLORS[(cats.length - 1) % GAUGE_COLORS.length] || '#c7cff8');
  const lines = ticks.map((col, i) => { const a = Math.PI - (i / (N - 1)) * Math.PI; const cx = 110, cy = 110, r1 = 72, r2 = 96;
    return `<line x1="${(cx + r1 * Math.cos(a)).toFixed(1)}" y1="${(cy - r1 * Math.sin(a)).toFixed(1)}" x2="${(cx + r2 * Math.cos(a)).toFixed(1)}" y2="${(cy - r2 * Math.sin(a)).toFixed(1)}" stroke="${col}" stroke-width="5" stroke-linecap="round"/>`; }).join('');
  return UI.raw(`<svg viewBox="0 0 220 120" class="gauge" role="img" aria-label="Courses by category">${lines}</svg>`);
}
// Soft area chart for the hero card (decorative).
const WAVE = UI.raw('<svg class="wave" viewBox="0 0 300 110" preserveAspectRatio="none" aria-hidden="true"><defs><linearGradient id="wg" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stop-color="#6d7ff0" stop-opacity=".55"/><stop offset="1" stop-color="#6d7ff0" stop-opacity="0"/></linearGradient></defs><path d="M0 70 C20 40 35 95 55 60 S90 20 110 55 S140 95 160 50 S195 10 215 45 S250 90 270 40 S295 30 300 35 V110 H0Z" fill="url(#wg)"/><path d="M0 70 C20 40 35 95 55 60 S90 20 110 55 S140 95 160 50 S195 10 215 45 S250 90 270 40 S295 30 300 35" fill="none" stroke="#5a6ee8" stroke-width="2"/></svg>');
const POP_ICONS = ['◆', '✦', '▲', '●'];

// Turn YouTube/Vimeo links into embeds; plain video files play natively.
function videoEmbed(url) {
  if (!url) return '';
  const yt = /(?:youtube\.com\/watch\?v=|youtu\.be\/)([\w-]{11})/.exec(url); if (yt) return html`<div class="video"><iframe src="https://www.youtube-nocookie.com/embed/${yt[1]}" allowfullscreen title="Lesson video"></iframe></div>`;
  const vm = /vimeo\.com\/(\d+)/.exec(url); if (vm) return html`<div class="video"><iframe src="https://player.vimeo.com/video/${vm[1]}" allowfullscreen title="Lesson video"></iframe></div>`;
  return html`<div class="video"><video src="${url}" controls></video></div>`;
}

async function home(_, __, el) {
  const [cats, list] = await Promise.all([api('/categories'), api('/courses?sort=popular')]);
  const total = cats.reduce((s, c) => s + c.n, 0);
  el.innerHTML = String(html`<div class="dash">
    <section class="hero-card">
      <div class="hero-card__copy"><h1>Keep learning something new every day</h1>
        <p>Learning is a continuous journey. Each day offers a chance to gain new knowledge, sharpen skills, and discover smarter ways to think and create.</p>
        <a class="btn primary pill" href="${UI.user?.role === 'instructor' ? '#/teach' : '#/courses'}">${UI.user?.role === 'instructor' ? 'Add Course' : 'Browse Courses'} <span class="plus">+</span></a></div>
      ${WAVE}<img class="hero-card__img" src="/img/hero.jpg?w=900" alt="Students learning together at a laptop">
    </section>
    <section class="panel"><div class="panel__head"><h3>Courses by Category</h3><span class="pill-sm">All time</span></div>
      <div class="gauge-wrap">${gauge(cats)}<div class="gauge-label"><span>Total Course</span><b>${total}</b></div></div>
      <ul class="legend">${cats.slice(0, 4).map((c, i) => html`<li><i style="background:${GAUGE_COLORS[i]}"></i>${c.name} <b>${c.n} Course${c.n === 1 ? '' : 's'}</b></li>`)}</ul></section>
    <section class="panel"><div class="panel__head"><h3>Popular This Week</h3><a class="dots" href="#/courses" aria-label="All courses">⋮</a></div>
      <div class="pop">${list.slice(0, 3).map((c, i) => html`<a class="pop__item" href="#/course/${c.id}"><span class="pop__icon">${POP_ICONS[i]}</span><span><b>${c.title}</b><small>${c.subtitle}</small></span><span class="pop__go">${UI.raw(ICON.arrow)}</span></a>`)}</div></section>
  </div>
  <div class="section-title"><h2>All Courses</h2><div class="row"><button class="circ" data-act="prev" aria-label="Previous">‹</button><button class="circ on" data-act="next" aria-label="Next">›</button></div></div>
  <div class="rail" id="rail">${list.map(card)}</div>`);
  const rail = el.querySelector('#rail');
  actions(el, { prev: () => rail.scrollBy({ left: -rail.clientWidth * 0.8, behavior: 'smooth' }), next: () => rail.scrollBy({ left: rail.clientWidth * 0.8, behavior: 'smooth' }) });
}
async function courses(_, q, el) {
  const [cats, list] = await Promise.all([api('/categories'), api('/courses?' + new URLSearchParams(q))]);
  const link = (k, v) => '#/courses?' + new URLSearchParams(Object.entries({ ...q, [k]: v }).filter(([, x]) => x));
  el.innerHTML = String(html`<div class="row between"><h1>Courses</h1><form id="s"><input name="q" placeholder="Search courses" value="${q.q || ''}" aria-label="Search"></form></div>
  <div class="row mb"><a class="chip ${!q.category ? 'on' : ''}" href="${link('category', '')}">All topics</a>${cats.map((c) => html`<a class="chip ${q.category === c.name ? 'on' : ''}" href="${link('category', c.name)}">${c.name}</a>`)}
    <span class="grow"></span>${[['', 'Any price'], ['free', 'Free'], ['paid', 'Paid']].map(([v, l]) => html`<a class="chip ${(q.price || '') === v ? 'on' : ''}" href="${link('price', v)}">${l}</a>`)}</div>
  ${list.length ? html`<div class="grid" style="--min:250px">${list.map(card)}</div>` : html`<div class="empty">No courses match.</div>`}`);
  el.querySelector('#s').onsubmit = (e) => { e.preventDefault(); location.hash = link('q', e.target.q.value); };
}

async function course({ id }, q, el) {
  if (q.payment === 'failed') toast('Payment was not completed', 'err');
  const c = await api('/courses/' + id);
  el.innerHTML = String(html`<section class="course-head"><div><span class="badge" style="background:#ffffff1a;color:#fff">${c.category} · ${c.level}</span><h1 class="mt">${c.title}</h1><p>${c.subtitle}</p>
    <p class="small">${stars(c.rating)} · ${c.students} students · ${c.lessons} lessons · ${hrs(c.minutes)} · by ${c.instructor}</p>
    <div class="row mt">${c.enrolled ? html`<a class="btn primary" href="#/learn/${c.id}">${c.status?.done ? 'Continue learning' : 'Start learning'}</a>`
      : html`<button class="btn primary" data-act="enroll">${c.price > 0 ? html`Buy for ${money(c.price)}` : 'Enrol for free'}</button>`}</div>
    ${c.status ? html`<div class="bar mt" style="max-width:320px;background:#ffffff22"><i style="width:${c.status.percent}%"></i></div>` : ''}</div><img src="${c.image}" alt=""></section>
  <div class="cols-2 mt"><section><h2>About this course</h2><p>${c.description}</p><h2 class="mt">Curriculum</h2>
    <ul class="curriculum">${c.curriculum.map((l) => html`<li><span>${l.position}. ${l.title}</span><span class="row small">${l.preview && !c.enrolled ? html`<button class="btn sm" data-act="preview" data-id="${l.id}">Preview</button>` : ''}<span class="muted">${l.minutes} min</span></span></li>`)}</ul>
    <h2 class="mt">Reviews</h2>${c.reviews.length ? c.reviews.map((r) => html`<div class="card mb"><b>${r.name}</b> ${stars(r.rating)}<p class="muted" style="margin:6px 0 0">${r.comment}</p></div>`) : html`<p class="muted">No reviews yet.</p>`}
    ${c.enrolled && UI.user ? html`<form id="rv" class="card stack"><h3 style="margin:0">Rate this course</h3><select name="rating" aria-label="Rating">${[5, 4, 3, 2, 1].map((n) => html`<option value="${n}">${'★'.repeat(n)}</option>`)}</select><textarea name="comment" placeholder="What did you think?"></textarea><button class="btn">Submit review</button></form>` : ''}</section>
  <aside class="card" style="align-self:start"><div class="row">${UI.avatar({ name: c.instructor, avatar: c.instructor_avatar }, 56)}<div><b>${c.instructor}</b><div class="muted small">Instructor</div></div></div><p class="small mt">${c.instructor_bio}</p></aside></div>`);
  actions(el, {
    enroll: async (b) => {
      if (!UI.user) { toast('Log in to enrol', 'err'); location.hash = '#/login'; return; }
      b.disabled = true;
      try { const r = await api.post(`/courses/${id}/enroll`); if (r.authorization_url) { toast('Redirecting to Paystack…'); location.href = r.authorization_url; return; } toast("You're enrolled!"); location.hash = '#/learn/' + id; }
      catch (e) { b.disabled = false; throw e; }
    },
    preview: async (b) => { const l = await api(`/lessons/${b.dataset.id}/preview`); modal(String(html`<h2>${l.title}</h2>${videoEmbed(l.video_url)}<div class="lesson-body">${l.content}</div>`)); },
  });
  el.querySelector('#rv')?.addEventListener('submit', async (e) => { e.preventDefault(); try { await api.post(`/courses/${id}/reviews`, formData(e.target)); toast('Thanks for your review'); course({ id }, {}, el); } catch (err) { toast(err.message, 'err'); } });
}

async function learn({ id, lesson }, q, el) {
  requireUser();
  if (q.payment === 'success') toast('Payment received — welcome to the course!');
  const d = await api('/learn/' + id);
  const cur = d.lessons.find((l) => String(l.id) === lesson) || d.lessons.find((l) => !l.done) || d.lessons[0];
  const isQuiz = lesson === 'quiz';
  const idx = d.lessons.indexOf(cur); const next = d.lessons[idx + 1];
  el.innerHTML = String(html`<p><a href="#/course/${id}">← ${d.course.title}</a></p><div class="player"><nav aria-label="Lessons">
    <div class="card" style="padding:14px"><b>${d.status.percent}% complete</b><div class="bar mt"><i style="width:${d.status.percent}%"></i></div></div>
    ${d.lessons.map((l) => html`<a class="${!isQuiz && l.id === cur?.id ? 'on' : ''}" href="#/learn/${id}/${l.id}"><span class="tick ${l.done ? 'done' : ''}">${l.done ? '✓' : ''}</span>${l.position}. ${l.title}</a>`)}
    ${d.status.hasQuiz ? html`<a class="${isQuiz ? 'on' : ''}" href="#/learn/${id}/quiz"><span class="tick ${d.status.bestScore >= 70 ? 'done' : ''}">?</span>Final quiz ${d.status.bestScore != null ? `(${d.status.bestScore}%)` : ''}</a>` : ''}
    ${d.status.certified ? html`<a href="#/certificate/${id}" class="btn primary">🎓 View certificate</a>` : ''}</nav>
  <section id="stage"></section></div>`);
  const stage = el.querySelector('#stage');
  if (isQuiz) return quiz(id, stage);
  if (!cur) { stage.innerHTML = '<div class="empty">This course has no lessons yet.</div>'; return; }
  stage.innerHTML = String(html`<h1>${cur.title}</h1>${videoEmbed(cur.video_url)}<div class="card lesson-body">${cur.content || 'No notes for this lesson.'}</div>
    <div class="row between mt"><button class="btn ${cur.done ? '' : 'primary'}" data-act="done">${cur.done ? '✓ Completed — undo' : 'Mark as complete'}</button>
    ${next ? html`<a class="btn" href="#/learn/${id}/${next.id}">Next: ${next.title} →</a>` : d.status.hasQuiz ? html`<a class="btn" href="#/learn/${id}/quiz">Take the quiz →</a>` : ''}</div>`);
  actions(stage, { done: async () => {
    const s = await api.post(`/lessons/${cur.id}/complete`, { done: !cur.done });
    if (!cur.done && s.certified) toast('🎓 Course complete — your certificate is ready!'); else if (!cur.done) toast('Lesson complete');
    location.hash = !cur.done && next ? `#/learn/${id}/${next.id}` : `#/learn/${id}/${cur.id}`; if (cur.done || !next) learn({ id, lesson: String(cur.id) }, {}, el);
  } });
}
async function quiz(id, stage) {
  const qs = await api(`/courses/${id}/quiz`);
  stage.innerHTML = String(html`<h1>Final quiz</h1><p class="muted">Score 70% or more to pass. You can retake it as often as you like.</p><form id="qz" class="stack">
    ${qs.map((q, i) => html`<fieldset class="card stack" style="margin:0" data-q="${q.id}"><legend style="font-weight:700">${i + 1}. ${q.question}</legend>${q.options.map((o, oi) => html`<label class="opt" data-o="${oi}"><input type="radio" name="${q.id}" value="${oi}" required> ${o}</label>`)}</fieldset>`)}
    <button class="btn primary">Submit answers</button></form>`);
  stage.querySelector('#qz').onsubmit = async (e) => {
    e.preventDefault(); const r = await api.post(`/courses/${id}/quiz`, { answers: formData(e.target) });
    for (const res of r.results) { const fs = stage.querySelector(`[data-q="${res.id}"]`); fs.querySelector(`[data-o="${res.answer}"]`).classList.add('right'); const picked = fs.querySelector('input:checked'); if (!res.correct) picked.closest('.opt').classList.add('wrong'); }
    e.target.querySelector('button').outerHTML = String(html`<div class="card row between"><b style="font-size:1.2rem">${r.passed ? '🎉 Passed' : 'Not yet'} — ${r.score}/${r.total} (${r.percent}%)</b>
      ${r.status.certified ? html`<a class="btn primary" href="#/certificate/${id}">Get certificate</a>` : html`<button type="button" class="btn" onclick="dispatchEvent(new HashChangeEvent('hashchange'))">Try again</button>`}</div>`);
    toast(r.passed ? 'You passed!' : 'Review the lessons and try again', r.passed ? 'ok' : 'err');
  };
}
async function certificate({ id }) {
  requireUser(); const c = await api('/certificate/' + id);
  return html`<div class="row between mb no-print"><a href="#/learn/${id}">← Back to course</a><button class="btn primary" onclick="print()">Print / save as PDF</button></div>
  <div class="cert"><span class="muted" style="letter-spacing:.2em">LEARNHUB</span><h1>Certificate of Completion</h1><p class="muted">This certifies that</p><p class="name">${c.student}</p>
    <p>has successfully completed</p><h2>${c.course}</h2><p class="muted">taught by ${c.instructor}${c.score != null ? ` · final quiz score ${c.score}%` : ''}</p>
    <div class="row between mt small muted"><span>Issued ${date(c.date)}</span><span>Certificate ID ${c.id}</span></div></div>`;
}
async function my() {
  requireUser(); const list = await api('/my/courses');
  return html`<h1>My learning</h1>${list.length ? html`<div class="grid" style="--min:250px">${list.map((c) => html`<div>${card(c)}<div class="row mt"><a class="btn sm primary" href="#/learn/${c.id}">Continue</a>${c.status.certified ? html`<a class="btn sm" href="#/certificate/${c.id}">🎓 Certificate</a>` : ''}</div></div>`)}</div>`
    : html`<div class="empty"><h3>You haven't enrolled yet</h3><a class="btn primary" href="#/courses">Find a course</a></div>`}`;
}

// ---------- instructor ----------
const CATS = ['Cybersecurity', 'Development', 'Design', 'Data', 'Business', 'Networking'];
const courseForm = (c = {}) => html`<form id="cf" class="stack"><h2>${c.id ? 'Course details' : 'New course'}</h2><label>Title<input name="title" required value="${c.title || ''}"></label><label>Subtitle<input name="subtitle" value="${c.subtitle || ''}"></label>
  <label>Description<textarea name="description">${c.description || ''}</textarea></label>
  <div class="row"><label class="grow">Category<select name="category">${CATS.map((x) => html`<option ${c.category === x ? 'selected' : ''}>${x}</option>`)}</select></label><label class="grow">Level<select name="level">${['Beginner', 'Intermediate', 'Advanced'].map((x) => html`<option ${c.level === x ? 'selected' : ''}>${x}</option>`)}</select></label>
  <label class="grow">Price GHS (0 = free)<input name="price" type="number" min="0" step="0.01" value="${c.price ?? 0}"></label></div><label>Cover image<input name="file" type="file" accept="image/*"></label><button class="btn primary">Save</button></form>`;
const withImage = async (form) => { const d = formData(form); delete d.file; const img = await fileToDataUrl(form.file?.files[0]); if (img) d.image = img; return d; };

async function teach(_, __, el) {
  requireUser('instructor'); const list = await api('/teach/courses');
  el.innerHTML = String(html`<div class="row between mb"><h1 style="margin:0">Instructor dashboard</h1><button class="btn primary" data-act="new">+ New course</button></div>
  <div class="grid mb" style="--min:180px">${[['Courses', list.length], ['Students', list.reduce((s, c) => s + c.students, 0)], ['Revenue', money(list.reduce((s, c) => s + c.revenue, 0))]].map(([k, v]) => html`<div class="card stat"><span>${k}</span><b>${v}</b></div>`)}</div>
  <div class="card flush table-wrap"><table><thead><tr><th>Course</th><th>Price</th><th>Lessons</th><th>Students</th><th>Status</th><th></th></tr></thead><tbody>
  ${list.map((c) => html`<tr><td><b>${c.title}</b><div class="muted small">${c.category}</div></td><td>${priceTag(c.price)}</td><td>${c.lessons}</td><td>${c.students}</td><td>${c.published ? html`<span class="badge ok">Published</span>` : html`<span class="badge">Draft</span>`}</td><td class="right"><a class="btn sm" href="#/teach/${c.id}">Manage</a></td></tr>`)}</tbody></table></div>`);
  actions(el, { new: () => modal(String(courseForm()), { onMount: (m, close) => m.querySelector('#cf').onsubmit = async (e) => { e.preventDefault(); try { const r = await api.post('/teach/courses', await withImage(e.target)); close(); location.hash = '#/teach/' + r.id; } catch (err) { toast(err.message, 'err'); } } }) });
}
async function teachCourse({ id }, q, el) {
  requireUser('instructor'); const c = await api('/teach/courses/' + id); const tab = q.tab || 'lessons';
  const lessonForm = (l = {}) => html`<form id="lf" class="stack"><h2>${l.id ? 'Edit lesson' : 'New lesson'}</h2><label>Title<input name="title" required value="${l.title || ''}"></label>
    <label>Video URL (YouTube, Vimeo or .mp4 — optional)<input name="video_url" value="${l.video_url || ''}"></label><label>Lesson notes<textarea name="content" rows="8">${l.content || ''}</textarea></label>
    <div class="row"><label class="grow">Minutes<input name="minutes" type="number" min="1" value="${l.minutes || 5}"></label><label class="row" style="font-weight:500"><input type="checkbox" name="preview" ${l.preview ? 'checked' : ''}> Free preview</label></div><button class="btn primary">Save lesson</button></form>`;
  el.innerHTML = String(html`<p><a href="#/teach">← Dashboard</a></p><div class="row between"><h1 style="margin:0">${c.title}</h1>
    <div class="row"><a class="btn sm" href="#/course/${c.id}">View page</a><button class="btn sm" data-act="edit">Edit details</button><button class="btn sm ${c.published ? '' : 'primary'}" data-act="publish">${c.published ? 'Unpublish' : 'Publish'}</button><button class="btn sm ghost danger" data-act="delCourse">Delete</button></div></div>
  <div class="tabs mt">${[['lessons', `Lessons (${c.lessons.length})`], ['quiz', `Quiz (${c.questions.length})`], ['students', `Students (${c.students.length})`]].map(([t, l]) => html`<a class="${tab === t ? 'on' : ''}" href="#/teach/${id}?tab=${t}">${l}</a>`)}</div>
  ${tab === 'lessons' ? html`<div class="card flush">${c.lessons.map((l, i) => html`<div class="row between" style="padding:12px 16px;border-bottom:1px solid var(--line)"><span>${l.position}. <b>${l.title}</b> <span class="muted small">${l.minutes} min ${l.preview ? '· preview' : ''} ${l.video_url ? '· video' : ''}</span></span>
      <span class="row"><button class="btn sm ghost" data-act="up" data-id="${l.id}" ${i ? '' : 'disabled'} aria-label="Move up">↑</button><button class="btn sm ghost" data-act="down" data-id="${l.id}" ${i < c.lessons.length - 1 ? '' : 'disabled'} aria-label="Move down">↓</button><button class="btn sm" data-act="editLesson" data-id="${l.id}">Edit</button><button class="btn sm ghost danger" data-act="delLesson" data-id="${l.id}">Delete</button></span></div>`)}
      <div style="padding:14px"><button class="btn primary" data-act="addLesson">+ Add lesson</button></div></div>`
  : tab === 'quiz' ? html`${c.questions.map((qq, i) => html`<div class="card mb row between"><div><b>${i + 1}. ${qq.question}</b><div class="small muted">${qq.options.map((o, oi) => (oi === qq.answer ? `✓ ${o}` : o)).join(' · ')}</div></div><button class="btn sm ghost danger" data-act="delQ" data-id="${qq.id}">Delete</button></div>`)}
      <form id="qf" class="card stack"><h3 style="margin:0">Add question</h3><label>Question<input name="question" required></label>
      ${[0, 1, 2, 3].map((i) => html`<label class="row" style="font-weight:500"><input type="radio" name="answer" value="${i}" ${i ? '' : 'checked'} aria-label="Correct answer"><input name="o${i}" placeholder="Option ${i + 1}${i < 2 ? '' : ' (optional)'}" ${i < 2 ? 'required' : ''} style="flex:1"></label>`)}
      <p class="small muted" style="margin:0">Select the circle next to the correct answer.</p><button class="btn">Add question</button></form>`
  : html`<div class="card flush table-wrap"><table><thead><tr><th>Student</th><th>Enrolled</th><th>Progress</th><th>Quiz</th><th>Certified</th></tr></thead><tbody>${c.students.map((s) => html`<tr><td>${s.name}<div class="muted small">${s.email}</div></td><td>${date(s.created_at)}</td><td style="min-width:140px"><div class="bar"><i style="width:${s.percent}%"></i></div><span class="small">${s.done}/${s.total}</span></td><td>${s.bestScore != null ? s.bestScore + '%' : '—'}</td><td>${s.certified ? '🎓' : ''}</td></tr>`)}</tbody></table>${c.students.length ? '' : html`<div class="empty">No students yet.</div>`}</div>`}`);
  const reload = () => teachCourse({ id }, q, el);
  const bindLesson = (submit) => (m, close) => m.querySelector('#lf').onsubmit = async (e) => { e.preventDefault(); const d = formData(e.target); d.preview = !!d.preview; try { await submit(d); close(); reload(); } catch (err) { toast(err.message, 'err'); } };
  el.querySelector('#qf')?.addEventListener('submit', async (e) => {
    e.preventDefault(); const d = formData(e.target); const opts = [0, 1, 2, 3].map((i) => d['o' + i]); const answer = +d.answer;
    if (!opts[answer]) return toast('The correct answer cannot be empty', 'err');
    const kept = opts.map((o, i) => ({ o, i })).filter((x) => x.o); const newAnswer = kept.findIndex((x) => x.i === answer);
    try { await api.post(`/teach/courses/${id}/questions`, { question: d.question, options: kept.map((x) => x.o), answer: newAnswer }); toast('Question added'); reload(); } catch (err) { toast(err.message, 'err'); }
  });
  actions(el, {
    edit: () => modal(String(courseForm(c)), { onMount: (m, close) => m.querySelector('#cf').onsubmit = async (e) => { e.preventDefault(); try { await api.put('/teach/courses/' + id, await withImage(e.target)); close(); toast('Saved'); reload(); } catch (err) { toast(err.message, 'err'); } } }),
    publish: async () => { await api.put('/teach/courses/' + id, { published: !c.published }); toast(c.published ? 'Course unpublished' : 'Course is live!'); reload(); },
    delCourse: async () => { if (!confirm('Delete this course for good?')) return; await api.del('/teach/courses/' + id); location.hash = '#/teach'; },
    addLesson: () => modal(String(lessonForm()), { onMount: bindLesson((d) => api.post(`/teach/courses/${id}/lessons`, d)) }),
    editLesson: (b) => { const l = c.lessons.find((x) => x.id === +b.dataset.id); modal(String(lessonForm(l)), { onMount: bindLesson((d) => api.put('/teach/lessons/' + l.id, d)) }); },
    delLesson: async (b) => { if (!confirm('Delete this lesson?')) return; await api.del('/teach/lessons/' + b.dataset.id); reload(); },
    up: async (b) => { await api.put('/teach/lessons/' + b.dataset.id, { move: -1 }); reload(); },
    down: async (b) => { await api.put('/teach/lessons/' + b.dataset.id, { move: 1 }); reload(); },
    delQ: async (b) => { await api.del('/teach/questions/' + b.dataset.id); reload(); },
  });
}

UI.router({
  '/': home, '/courses': courses, '/course/:id': course, '/learn/:id': learn, '/learn/:id/:lesson': learn, '/certificate/:id': certificate, '/my': my, '/teach': teach, '/teach/:id': teachCourse,
  '/profile': () => { const u = requireUser(); return html`<section class="auth-card card row">${UI.avatar(u, 56)}<div><h2 style="margin:0">${u.name}</h2><span class="muted">${u.email}</span> <span class="badge info">${u.role}</span></div></section>`; },
  '/login': () => authView({ title: 'Welcome back, learner', demo: [{ label: 'Student', email: 'student@learnhub.test' }, { label: 'Instructor', email: 'instructor@learnhub.test' }], onDone: () => (location.hash = UI.user.role === 'instructor' ? '#/teach' : '#/my') }),
  '/register': () => authView({ mode: 'register', roles: [{ value: 'student', label: 'Student' }, { value: 'instructor', label: 'Instructor' }], onDone: () => (location.hash = UI.user.role === 'instructor' ? '#/teach' : '#/courses') }),
}, { before: shell });
