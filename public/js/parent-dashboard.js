// ReadQuest parent-dashboard bundle.
async function parentDashboard() {
  const data = await loadParentDashboard();
  setView(`
    <section class="panel">
      <h2>Welcome, ${escapeHtml(data.parent.name)}</h2>
      <p class="muted">Manage child accounts, reset passwords, view progress, and guide reading practice from one parent space.</p>
      <div class="actions">
        <button class="primary" onclick="go('createChild')">Create Child Account</button>
        <button class="danger" onclick="deleteParentAccount()">Delete Parent Account</button>
      </div>
    </section>
    <section class="grid" style="margin-top:1rem">
      ${data.children.length ? data.children.map(childProgressCard).join("") : `<div class="card"><h3>No child accounts yet</h3><p class="muted">Create a child login to begin reading practice.</p></div>`}
    </section>
  `);
}

function childProgressCard(item) {
  const child = item.student;
  return `
    <article class="card">
      <h3>${escapeHtml(child.name)}</h3>
      <div class="grid">
        <div class="stat"><span>Stories</span><strong>${item.storiesCompleted}</strong></div>
        <div class="stat"><span>Average</span><strong>${item.quizAverage}%</strong></div>
        <div class="stat"><span>Reading Level</span><strong>${item.student.reading_level || 2}</strong></div>
        <div class="stat"><span>This Week</span><strong>${item.weekly.storiesCompleted}</strong></div>
      </div>
      <p><strong>This week:</strong> Stories completed: ${item.weekly.storiesCompleted}. Average score: ${item.weekly.averageScore}%. Strongest skill: ${escapeHtml(item.weekly.strongestSkill)}. Needs practice: ${escapeHtml(item.weekly.needsPractice)}.</p>
      <div class="actions">
        <button class="ghost" onclick="openPasswordReset(${child.id}, '${escapeHtml(child.name)}')">Reset Password</button>
        <button class="ghost" onclick="openControls(${child.id})">Parent Controls</button>
        <button class="ghost" onclick="parentBookReports(${child.id})">Book Reports</button>
        <button class="ghost" onclick="parentQuizReview(${child.id})">Quizzes</button>
        <button class="danger" onclick="deleteChildAccount(${child.id}, '${escapeHtml(child.name)}')">Delete Child</button>
      </div>
    </article>
  `;
}

async function parentQuizReview(studentId) {
  const data = await api(`/api/parent/students/${studentId}/quizzes`);
  setView(`
    <section class="panel">
      <h2>${escapeHtml(data.student.name)}'s Quizzes</h2>
      <div class="actions"><button class="ghost" onclick="go('parentDashboard')">Back to Dashboard</button></div>
      <div class="report-list">
        ${data.quizzes.length ? data.quizzes.map(quizReviewCard).join("") : `<p class="muted">No completed quizzes yet.</p>`}
      </div>
    </section>
  `);
}

function quizReviewCard(session) {
  const open = session.open_responses || [];
  const questions = session.passage?.questions_json || [];
  return `
    <article class="card report-card">
      <h3>${escapeHtml(session.passage?.title || session.topic || "Quiz")}</h3>
      <p class="muted">${escapeHtml(session.topic || "Reading")} - ${new Date(session.created_at).toLocaleString()}</p>
      <div class="grid">
        <div class="stat compact"><span>Score</span><strong>${session.score}%</strong></div>
        <div class="stat compact"><span>Points</span><strong>${session.earned_points ?? session.score}</strong></div>
      </div>
      ${questions.length ? `
        <details class="quiz-review" open>
          <summary>Review Questions and Answers</summary>
          <div class="quiz-answer-list">
            ${questions.map((question, index) => quizAnswerReview(session, question, index)).join("")}
          </div>
        </details>
      ` : `<p class="notice">The original quiz questions are not available for this older session.</p>`}
      ${open.length ? `<h3>Written Response</h3>${open.map((item) => `
        <div class="notice">
          <strong>${escapeHtml(item.question)}</strong>
          <p>${escapeHtml(item.response || "No response")}</p>
          ${item.grade ? `<p><strong>${Number(item.grade.accuracy || 0)}% accuracy - ${Math.round(Number(item.grade.credit || 0) * 100)}% credit</strong></p><p>${escapeHtml(item.grade.feedback || "")}</p>` : ""}
        </div>
      `).join("")}` : ""}
    </article>
  `;
}

function quizAnswerReview(session, question, index) {
  const answers = session.answers || [];
  const selected = answers[index];
  const isOpenEnded = question.type === "open_ended";
  const openResponse = (session.open_responses || []).find((item) => item.question === question.question);
  if (isOpenEnded) {
    const grade = openResponse?.grade;
    return `
      <div class="quiz-answer-row ${Number(grade?.credit || 0) >= 1 ? "correct" : Number(grade?.credit || 0) > 0 ? "partial" : "wrong"}">
        <div class="quiz-answer-heading">
          <strong>${index + 1}. ${escapeHtml(question.question)}</strong>
          <span>${grade ? `${Number(grade.accuracy || 0)}% accuracy` : "Written answer"}</span>
        </div>
        <p><strong>Child's answer:</strong> ${escapeHtml(String(selected || openResponse?.response || "No answer"))}</p>
        ${question.sampleAnswer ? `<p><strong>What to look for:</strong> ${escapeHtml(question.sampleAnswer)}</p>` : ""}
        ${grade?.feedback ? `<p><strong>Feedback:</strong> ${escapeHtml(grade.feedback)}</p>` : ""}
        ${question.explanation ? `<p><strong>Explanation:</strong> ${escapeHtml(question.explanation)}</p>` : ""}
      </div>
    `;
  }

  const answerIndex = Number(question.answerIndex);
  const selectedIndex = Number(selected);
  const options = Array.isArray(question.options) ? question.options : [];
  const isCorrect = selectedIndex === answerIndex;
  return `
    <div class="quiz-answer-row ${isCorrect ? "correct" : "wrong"}">
      <div class="quiz-answer-heading">
        <strong>${index + 1}. ${escapeHtml(question.question)}</strong>
        <span>${isCorrect ? "Correct" : "Incorrect"}</span>
      </div>
      <p><strong>Child's answer:</strong> ${escapeHtml(options[selectedIndex] || "No answer")}</p>
      <p><strong>Correct answer:</strong> ${escapeHtml(options[answerIndex] || "Answer unavailable")}</p>
      ${options.length ? `
        <ul class="answer-choice-review">
          ${options.map((option, optionIndex) => `
            <li class="${optionIndex === answerIndex ? "correct-choice" : ""} ${optionIndex === selectedIndex ? "selected-choice" : ""}">
              <span>${escapeHtml(option)}</span>
              <em>${optionIndex === answerIndex ? "Correct answer" : optionIndex === selectedIndex ? "Child's answer" : ""}</em>
            </li>
          `).join("")}
        </ul>
      ` : ""}
      ${question.explanation ? `<p><strong>Explanation:</strong> ${escapeHtml(question.explanation)}</p>` : ""}
    </div>
  `;
}

async function parentBookReports(studentId) {
  const data = await loadParentDashboard();
  const child = data.children.find((item) => item.student.id === studentId);
  if (!child) return go("parentDashboard");
  const combinedData = await api(`/api/parent/students/${studentId}/book-reports/combined`);
  state.parentCombinedReports = combinedData.combined || [];
  setView(`
    <section class="panel">
      <h2>${escapeHtml(child.student.name)}'s Book Reports</h2>
      <div class="actions"><button class="ghost" onclick="go('parentDashboard')">Back to Dashboard</button></div>
      ${combinedReportSection(state.parentCombinedReports, false)}
      <div class="report-list">
        ${child.bookReports?.length ? child.bookReports.map((report) => reportCard(report, false)).join("") : `<p class="muted">No saved reports yet.</p>`}
      </div>
    </section>
  `);
}

function showParentCombinedReport(index) {
  const group = state.parentCombinedReports[index];
  if (!group) return;
  setView(combinedReportView(group, "go('parentDashboard')"));
}

async function deleteChildAccount(id, name) {
  const confirmed = confirm(`Delete ${name}'s child account and all reading progress? This cannot be undone.`);
  if (!confirmed) return;
  await api(`/api/parent/students/${id}`, { method: "DELETE" });
  go("parentDashboard");
}

async function deleteParentAccount() {
  const first = confirm("Delete your parent account, all child accounts, and progress? This cannot be undone.");
  if (!first) return;
  const password = prompt("Enter your parent password to confirm account deletion.");
  if (!password) return;
  try {
    await api("/api/parent/account", { method: "DELETE", body: { password } });
    state.me = null;
    state.dashboard = null;
    go("home");
  } catch (err) {
    alert(err.message);
  }
}

async function createChild() {
  if (!state.dashboard?.readingLevels) await loadParentDashboard();
  setView(`
    <form class="form" onsubmit="submitChild(event)">
      <h2>Create Child Account</h2>
      <label class="field">Child name<input id="childName" /></label>
      <label class="field">Username<input id="childUsername" /></label>
      <label class="field">Password<input id="childPassword" type="password" autocomplete="new-password" /></label>
      <label class="field">Confirm password<input id="childPasswordConfirm" type="password" autocomplete="new-password" /></label>
      <label class="field">Grade level<input id="gradeLevel" type="number" min="1" max="12" value="3" /></label>
      <label class="field">Reading level
        <select id="readingLevel">
          ${readingLevelOptions(3)}
        </select>
      </label>
      <button class="primary" type="submit">Create Account</button>
      <p id="formError" class="error"></p>
    </form>
  `);
}

async function submitChild(event) {
  event.preventDefault();
  const error = document.querySelector("#formError");
  error.textContent = "";
  if (rawValue("childPassword") !== rawValue("childPasswordConfirm")) {
    error.textContent = "Child passwords must match.";
    return;
  }
  try {
    await api("/api/parent/students", {
      method: "POST",
      body: {
        name: value("childName"),
        username: value("childUsername"),
        password: rawValue("childPassword"),
        password_confirmation: rawValue("childPasswordConfirm"),
        grade_level: value("gradeLevel"),
        reading_level: value("readingLevel")
      }
    });
    go("parentDashboard");
  } catch (err) {
    error.textContent = err.message;
  }
}

function openPasswordReset(id, name) {
  setView(`
    <form class="form" onsubmit="submitPasswordReset(event, ${id})">
      <h2>Update Child Password</h2>
      <p class="muted">Reset password for ${name}.</p>
      <label class="field">New password<input id="newPassword" type="password" autocomplete="new-password" /></label>
      <button class="primary" type="submit">Update Password</button>
      <p id="formError" class="error"></p>
    </form>
  `);
}

const updatePassword = () => parentDashboard();

async function submitPasswordReset(event, id) {
  event.preventDefault();
  try {
    await api(`/api/parent/students/${id}/password`, { method: "PATCH", body: { password: rawValue("newPassword") } });
    go("parentDashboard");
  } catch (err) {
    document.querySelector("#formError").textContent = err.message;
  }
}

async function openControls(studentId) {
  const data = await loadParentDashboard();
  const current = data;
  const control = (current.children || []).find((item) => item.student.id === studentId);
  const dbControl = control?.controls || null;
  setView(`
    <form class="form" onsubmit="submitControls(event, ${studentId})">
      <h2>Parent Controls</h2>
      <label class="field">Reading level
        <select id="controlReadingLevel">
          ${readingLevelOptions(control?.student.reading_level || 2)}
        </select>
      </label>
      <label class="field">Daily reading goal<input id="dailyGoal" type="number" min="1" value="${dbControl?.daily_goal || 1}" /></label>
      <label class="field">Weekly reading goal<input id="weeklyGoal" type="number" min="1" value="${dbControl?.weekly_goal || 5}" /></label>
      <div class="field">Allowed topics
        <div class="grid">
          ${Object.keys(topicIcons).map((topic) => `<label><input type="checkbox" name="topics" value="${topic}" checked /> ${topic}</label>`).join("")}
        </div>
      </div>
      <label><input id="hintsAllowed" type="checkbox" checked /> Hints allowed</label><br />
      <label><input id="autoLevel" type="checkbox" checked /> Automatic reading level movement allowed</label>
      <div class="actions"><button class="primary" type="submit">Save Controls</button></div>
      <p id="formError" class="error"></p>
    </form>
  `);
}

async function submitControls(event, studentId) {
  event.preventDefault();
  const allowed_topics = [...document.querySelectorAll("input[name='topics']:checked")].map((item) => item.value);
  try {
    await api(`/api/parent/controls/${studentId}`, {
      method: "PATCH",
      body: {
        daily_goal: value("dailyGoal"),
        weekly_goal: value("weeklyGoal"),
        reading_level: value("controlReadingLevel"),
        allowed_topics,
        hints_allowed: document.querySelector("#hintsAllowed").checked,
        auto_level_up_allowed: document.querySelector("#autoLevel").checked
      }
    });
    go("parentDashboard");
  } catch (err) {
    document.querySelector("#formError").textContent = err.message;
  }
}

async function progressReport() {
  const data = await loadParentDashboard();
  const period = state.progressPeriod || "week";
  const type = state.progressType || "all";
  const ranges = progressRanges();
  const range = ranges[period] || ranges.week;
  setView(`
    <section class="panel">
      <h2>Progress Reports</h2>
      <div class="toolbar">
        <button class="mini" onclick="setProgressFilter('day')">Day</button>
        <button class="mini" onclick="setProgressFilter('week')">Week</button>
        <button class="mini" onclick="setProgressFilter('month')">Month</button>
        <button class="mini" onclick="setProgressFilter('year')">Year</button>
        <button class="mini" onclick="customProgressFilter()">Custom</button>
        <select id="progressType" onchange="setProgressType(this.value)">
          ${["all", "read", "book report", "quiz"].map((item) => `<option value="${item}" ${type === item ? "selected" : ""}>${item === "all" ? "All types" : item}</option>`).join("")}
        </select>
      </div>
      <p class="muted">Showing ${range.label}${type !== "all" ? ` - ${escapeHtml(type)}` : ""}</p>
      <div class="report-list">
        ${data.children.map((item) => `
          <article class="card">
            <h3>${escapeHtml(item.student.name)}</h3>
            ${progressActivityList(item, range.start, range.end, type)}
          </article>
        `).join("")}
      </div>
    </section>
  `);
}

function progressRanges() {
  const nowDate = new Date();
  const startOfDay = new Date(nowDate.getFullYear(), nowDate.getMonth(), nowDate.getDate());
  return {
    day: { label: "today", start: startOfDay, end: nowDate },
    week: { label: "this week", start: new Date(Date.now() - 7 * 24 * 60 * 60 * 1000), end: nowDate },
    month: { label: "this month", start: new Date(nowDate.getFullYear(), nowDate.getMonth(), 1), end: nowDate },
    year: { label: "this year", start: new Date(nowDate.getFullYear(), 0, 1), end: nowDate },
    custom: {
      label: `${state.progressStart || "custom start"} to ${state.progressEnd || "custom end"}`,
      start: state.progressStart ? new Date(state.progressStart) : new Date(0),
      end: state.progressEnd ? new Date(`${state.progressEnd}T23:59:59`) : nowDate
    }
  };
}

function setProgressFilter(period) {
  state.progressPeriod = period;
  progressReport();
}

function setProgressType(type) {
  state.progressType = type;
  progressReport();
}

function customProgressFilter() {
  const start = prompt("Start date (YYYY-MM-DD)", state.progressStart || new Date().toISOString().slice(0, 10));
  if (!start) return;
  const end = prompt("End date (YYYY-MM-DD)", state.progressEnd || new Date().toISOString().slice(0, 10));
  if (!end) return;
  state.progressStart = start;
  state.progressEnd = end;
  state.progressPeriod = "custom";
  progressReport();
}

function progressActivityList(item, start, end, type) {
  const activities = [
    ...(item.daily || []).map((session) => ({
      type: session.topic === "Book" ? "quiz" : "read",
      title: session.passage?.title || session.topic || "Reading passage",
      score: session.score,
      date: session.created_at
    })),
    ...(item.bookReports || []).map((report) => ({
      type: "book report",
      title: `${report.book_title}${report.chapter ? ` - ${report.chapter}` : ""}`,
      score: report.accuracy?.score,
      date: report.updated_at || report.created_at
    })),
    ...(item.quizDrafts || []).filter(() => false)
  ].filter((activity) => {
    const when = new Date(activity.date);
    return when >= start && when <= end && (type === "all" || activity.type === type);
  }).sort((a, b) => new Date(b.date) - new Date(a.date));

  if (!activities.length) return `<p class="muted">No completed activity in this range.</p>`;
  return `
    <table class="table">
      <thead><tr><th>Date</th><th>Type</th><th>Completed</th><th>Score</th></tr></thead>
      <tbody>
        ${activities.map((activity) => `
          <tr>
            <td>${new Date(activity.date).toLocaleDateString()}</td>
            <td>${escapeHtml(activity.type)}</td>
            <td>${escapeHtml(activity.title)}</td>
            <td>${Number.isFinite(Number(activity.score)) ? `${Number(activity.score)}%` : "Saved"}</td>
          </tr>
        `).join("")}
      </tbody>
    </table>
  `;
}
