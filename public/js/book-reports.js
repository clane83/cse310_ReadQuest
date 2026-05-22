// ReadQuest book-reports bundle.
async function bookReport() {
  const data = await api("/api/child/book-reports");
  state.bookReports = data.reports || [];
  state.combinedReports = data.combined || [];
  const completedReports = state.bookReports.filter((report) => report.report_text && report.accuracy && Number.isFinite(Number(report.accuracy.score)));
  const draftReports = state.bookReports.filter((report) => !completedReports.some((completed) => completed.id === report.id));
  setView(`
    <section class="panel">
      <div class="goal-panel-head">
        <div>
          <h2>Book Reports</h2>
          <p class="muted">Create a new report or open an existing report to update only your writing.</p>
        </div>
        <button class="primary" onclick="go('createBookReport')">Create New Book Report</button>
      </div>
      ${combinedReportSection(state.combinedReports, true)}
      <h3>Completed Book Reports</h3>
      <div class="report-list">
        ${completedReports.length ? completedReports.map((report) => reportCard(report)).join("") : `<p class="muted">No completed book reports yet.</p>`}
      </div>
      ${draftReports.length ? `
        <h3>Drafts</h3>
        <div class="report-list">
          ${draftReports.map((report) => reportCard(report)).join("")}
        </div>
      ` : ""}
    </section>
  `);
}

async function createBookReport() {
  const data = await api("/api/child/book-reports");
  state.bookReports = data.reports || [];
  state.combinedReports = data.combined || [];
  const level = state.dashboard?.progress?.student?.reading_level || state.me?.user?.reading_level || 3;
  const completedReports = state.bookReports.filter((report) => report.report_text && report.accuracy && Number.isFinite(Number(report.accuracy.score)));
  setView(`
    <section class="two">
      <form class="form" onsubmit="submitBookReport(event)">
        <h2>New Book Report</h2>
        <input id="reportId" type="hidden" />
        <p class="muted">Write a report about any book. ReadQuest will save it and check whether it seems accurate and complete.</p>
        <label class="field">Book title<input id="reportBookTitle" placeholder="The Indian in the Cupboard" /></label>
        <label class="field">Author<input id="reportAuthor" placeholder="Lynne Reid Banks" /></label>
        <label class="field">Report type
          <select id="reportScope" onchange="toggleReportChapter()">
            <option value="whole_book">Entire book</option>
            <option value="chapter">Just one chapter</option>
          </select>
        </label>
        <label class="field" id="reportChapterField" style="display:none">Chapter<input id="reportChapter" placeholder="Chapter 3" /></label>
        <p class="notice">Reading level: Level ${Number(level)}. Your parent can change this for future reports.</p>
        <input id="reportReadingLevel" type="hidden" value="${Number(level)}" />
        <label class="field">Your report
          <textarea id="reportText" rows="12" placeholder="Include the main characters, setting, important events, the problem, how it ends, and your opinion."></textarea>
        </label>
        <button class="primary" id="reportSubmitButton" type="submit">Save Report</button>
        <button class="ghost" type="button" onclick="go('bookReport')">Back to Reports</button>
        <p id="formError" class="error"></p>
      </form>
      <aside class="panel">
        <h2>Completed Reports</h2>
        ${combinedReportSection(state.combinedReports, true)}
        <div class="report-list">
          ${completedReports.length ? completedReports.map((report) => reportCard(report)).join("") : `<p class="muted">No completed book reports yet.</p>`}
        </div>
      </aside>
    </section>
  `);
}

function combinedReportSection(groups, childView = true) {
  const chapterGroups = (groups || []).filter((group) => group.chapter_count > 0);
  if (!chapterGroups.length) return "";
  return `
    <div class="combined-section">
      <h3>Combined Chapter Reports</h3>
      ${chapterGroups.map((group, index) => `
        <article class="card report-card">
          <h3>${escapeHtml(group.book_title)}</h3>
          <p class="muted">${escapeHtml(group.author || "Unknown author")} - ${group.chapter_count} chapter report${group.chapter_count === 1 ? "" : "s"}</p>
          ${group.average_accuracy !== null ? `<div class="stat compact"><span>Avg. Accuracy</span><strong>${group.average_accuracy}%</strong></div>` : `<p class="notice">Chapter drafts saved. Add report text to check accuracy.</p>`}
          <button class="mini" onclick="${childView ? `showCombinedReport(${index})` : `showParentCombinedReport(${index})`}">View Combined</button>
        </article>
      `).join("")}
    </div>
  `;
}

function combinedReportView(group, backAction) {
  return `
    <section class="panel">
      <h2>${escapeHtml(group.book_title)} Combined Chapter Report</h2>
      <p class="muted">${escapeHtml(group.author || "Unknown author")} - ${group.chapter_count} chapter report${group.chapter_count === 1 ? "" : "s"}</p>
      <div class="actions"><button class="ghost" onclick="${backAction}">Back to Reports</button></div>
      ${group.average_accuracy !== null ? `<div class="stat compact"><span>Average Accuracy</span><strong>${group.average_accuracy}%</strong></div>` : `<p class="notice">No checked chapter reports yet.</p>`}
      <div class="report-list">
        ${group.chapters.map((chapter) => `
          <article class="card report-card">
            <h3>${escapeHtml(chapter.chapter)}</h3>
            ${chapter.accuracy ? `<p><strong>${Number(chapter.accuracy.score || 0)}% - ${escapeHtml(chapter.accuracy.status || "Checked")}</strong></p>` : `<p class="notice">Draft chapter report.</p>`}
            <p>${escapeHtml(chapter.report_text || "No report text yet.")}</p>
          </article>
        `).join("")}
      </div>
    </section>
  `;
}

function showCombinedReport(index) {
  const group = state.combinedReports[index];
  if (!group) return;
  setView(combinedReportView(group, "go('bookReport')"));
}

function reportCard(report, editable = true) {
  const accuracy = report.accuracy || {};
  const hasCheck = report.report_text && report.accuracy && Number.isFinite(Number(accuracy.score));
  const scope = report.report_scope === "chapter" ? `Chapter report${report.chapter ? `: ${escapeHtml(report.chapter)}` : ""}` : "Entire book";
  const coverage = Number(accuracy.coverage_percent || 0);
  const needsHelp = hasCheck && (Number(accuracy.score || 0) < 80 || (report.report_scope !== "chapter" && coverage < 50));
  return `
    <article class="card report-card ${editable ? "clickable-card" : ""}" ${editable ? `onclick="openReportById(${report.id})"` : ""}>
      <h3>${escapeHtml(report.book_title)}</h3>
      <p class="muted">${escapeHtml(report.author || "Unknown author")} - ${scope}</p>
      ${hasCheck ? `<div class="stat compact"><span>Accuracy</span><strong>${Number(accuracy.score || 0)}%</strong></div>` : `<p class="notice">Draft saved. Add a report to check accuracy.</p>`}
      ${hasCheck && report.report_scope !== "chapter" ? `<div class="stat compact"><span>Book Coverage</span><strong>${coverage}%</strong></div>` : ""}
      ${hasCheck ? `<p><strong>${escapeHtml(accuracy.status || "Checked")}</strong></p>` : ""}
      ${needsHelp ? (accuracy.improvement_questions || []).slice(0, 2).map((item) => `<p class="muted">Question to answer: ${escapeHtml(item)}</p>`).join("") : ""}
      ${editable ? `<button class="mini" type="button" onclick="event.stopPropagation(); openReportById(${report.id})">Open and Edit Report</button>` : ""}
    </article>
  `;
}

function toggleReportChapter() {
  const scope = value("reportScope");
  const field = document.querySelector("#reportChapterField");
  if (field) field.style.display = scope === "chapter" ? "grid" : "none";
}

function openReportById(id) {
  const report = state.bookReports.find((item) => item.id === id);
  if (!report) return;
  setView(reportEditorView(report));
}

function reportEditorView(report) {
  const accuracy = report.accuracy || null;
  const score = accuracy && Number.isFinite(Number(accuracy.score)) ? Number(accuracy.score) : null;
  const coverage = accuracy && Number.isFinite(Number(accuracy.coverage_percent)) ? Number(accuracy.coverage_percent) : null;
  const needsHelp = score !== null && (score < 80 || (report.report_scope !== "chapter" && Number(coverage || 0) < 50));
  const prompts = needsHelp ? (accuracy.improvement_questions || fallbackReportQuestions(report)).slice(0, 6) : [];
  const scopeLabel = report.report_scope === "chapter" ? "Chapter report" : "Entire book";
  return `
    <section class="three report-workspace">
      <aside class="panel">
        <h2>Report Score</h2>
        ${score !== null ? `<div class="stat compact"><span>Accuracy</span><strong>${score}%</strong></div><p class="muted">${escapeHtml(accuracy.status || "Checked")}</p>` : `<p class="notice">Draft saved. Add more report text to check accuracy.</p>`}
        ${score !== null && report.report_scope !== "chapter" ? `<div class="stat compact"><span>Book Coverage</span><strong>${Number(coverage || 0)}%</strong></div><p class="muted">Whole-book reports use coverage and accuracy to show how complete the report is.</p>` : ""}
      </aside>
      <form class="form" onsubmit="submitReportUpdate(event, ${report.id})">
        <h2>Your Report</h2>
        <p class="muted">The book, chapter, and reading level stay locked for this saved report.</p>
        <div class="readonly-list">
          <p><span>Book</span><strong>${escapeHtml(report.book_title)}</strong></p>
          <p><span>Author</span><strong>${escapeHtml(report.author || "Unknown")}</strong></p>
          <p><span>Type</span><strong>${scopeLabel}</strong></p>
          ${report.report_scope === "chapter" ? `<p><span>Chapter</span><strong>${escapeHtml(report.chapter || "Chapter")}</strong></p>` : ""}
          <p><span>Reading Level</span><strong>Level ${Number(report.reading_level || 3)}</strong></p>
        </div>
        <label class="field">Report text
          <textarea id="reportEditText" rows="16">${escapeHtml(report.report_text || "")}</textarea>
        </label>
        <button class="primary" type="submit">Save Updates</button>
        <button class="ghost" type="button" onclick="go('bookReport')">Back to Reports</button>
        <p id="formError" class="error"></p>
      </form>
      <aside class="panel">
        <h2>Accuracy Help</h2>
        ${prompts.length ? `
          <p class="muted">Answer these in your report to make it stronger.</p>
          <div class="report-prompts">
            ${prompts.map((item) => `<p>${escapeHtml(item)}</p>`).join("")}
          </div>
        ` : score !== null ? `<p class="notice">Great job. Your report is strong, so you do not need extra helper questions right now.</p>` : `<p class="notice">Save a fuller report to get accuracy help.</p>`}
      </aside>
    </section>
  `;
}

function fallbackReportQuestions(report) {
  return [
    `Which characters matter most in ${report.book_title}, and what do they want?`,
    report.report_scope === "chapter" ? `What happened in ${report.chapter || "this chapter"} that changed the story?` : "What are two important events from the beginning, middle, or end?",
    "What problem or conflict should your report explain?",
    "What detail from the reading supports your opinion?"
  ];
}

async function submitReportUpdate(event, id) {
  event.preventDefault();
  const report = state.bookReports.find((item) => item.id === id);
  if (!report) return go("bookReport");
  const error = document.querySelector("#formError");
  const reportText = value("reportEditText");
  error.textContent = reportText.length >= 120 ? "Checking your report..." : "Saving draft...";
  try {
    const result = await api(`/api/child/book-reports/${id}`, {
      method: "PATCH",
      body: {
        book_title: report.book_title,
        author: report.author,
        report_scope: report.report_scope,
        chapter: report.chapter,
        reading_level: report.reading_level,
        report_text: reportText
      }
    });
    const index = state.bookReports.findIndex((item) => item.id === id);
    if (index !== -1) state.bookReports[index] = result.report;
    setView(reportEditorView(result.report));
  } catch (err) {
    error.textContent = err.message;
  }
}

function editReportById(id) {
  const report = state.bookReports.find((item) => item.id === id);
  if (!report) return;
  document.querySelector("#reportId").value = report.id || "";
  document.querySelector("#reportBookTitle").value = report.book_title || "";
  document.querySelector("#reportAuthor").value = report.author || "";
  document.querySelector("#reportScope").value = report.report_scope || "whole_book";
  document.querySelector("#reportChapter").value = report.chapter || "";
  document.querySelector("#reportReadingLevel").value = report.reading_level || 3;
  document.querySelector("#reportText").value = report.report_text || "";
  document.querySelector("#reportSubmitButton").textContent = "Update and Save Report";
  toggleReportChapter();
  window.scrollTo({ top: 0, behavior: "smooth" });
}

function clearReportForm() {
  document.querySelector("#reportId").value = "";
  document.querySelector("#reportBookTitle").value = "";
  document.querySelector("#reportAuthor").value = "";
  document.querySelector("#reportScope").value = "whole_book";
  document.querySelector("#reportChapter").value = "";
  document.querySelector("#reportReadingLevel").value = "3";
  document.querySelector("#reportText").value = "";
  document.querySelector("#reportSubmitButton").textContent = "Save Report";
  toggleReportChapter();
}

async function submitBookReport(event) {
  event.preventDefault();
  const error = document.querySelector("#formError");
  const reportText = value("reportText");
  error.textContent = reportText.length >= 120 ? "Checking your report..." : "Saving draft...";
  const id = value("reportId");
  try {
    const result = await api(id ? `/api/child/book-reports/${id}` : "/api/child/book-reports", {
      method: id ? "PATCH" : "POST",
      body: {
        book_title: value("reportBookTitle"),
        author: value("reportAuthor"),
        report_scope: value("reportScope"),
        chapter: value("reportChapter"),
        reading_level: value("reportReadingLevel"),
        report_text: reportText
      }
    });
    const accuracy = result.report.accuracy;
    alert(accuracy ? `Report saved. Accuracy check: ${accuracy.score}% - ${accuracy.status}` : "Draft report saved.");
    go("bookReport");
  } catch (err) {
    error.textContent = err.message;
  }
}
