// ReadQuest rewards-admin bundle.
async function badges() {
  setView(`
    <section class="panel">
      <h2>Badges Removed</h2>
      <p class="muted">This app now focuses on reading practice and progress feedback.</p>
      <div class="actions">
        <button class="primary" onclick="go('childDashboard')">Back to Dashboard</button>
      </div>
    </section>
  `);
}

async function childRewards() {
  setView(`
    <section class="panel centered-hub">
      <h2>Rewards Removed</h2>
      <p class="muted">This app now focuses on reading practice and progress feedback.</p>
      <div class="actions">
        <button class="primary" onclick="go('childDashboard')">Back to Dashboard</button>
      </div>
    </section>
  `);
}

async function adminDashboard() {
  const data = await api("/api/admin/dashboard");
  setView(`
    <section class="panel">
      <h2>Admin Dashboard</h2>
      <div class="grid">
        <div class="stat"><span>Parents</span><strong>${data.users.parents}</strong></div>
        <div class="stat"><span>Students</span><strong>${data.users.students}</strong></div>
        <div class="stat"><span>Sessions</span><strong>${data.usage.sessions}</strong></div>
        <div class="stat"><span>Average Score</span><strong>${data.usage.averageScore}%</strong></div>
      </div>
    </section>
    <section class="panel" style="margin-top:1rem">
      <h2>Content Library</h2>
      <table class="table">
        <thead><tr><th>Title</th><th>Topic</th><th>Level</th><th>Status</th><th>Action</th></tr></thead>
        <tbody>
          ${data.passages.map((passage) => `
            <tr>
              <td>${escapeHtml(passage.title)}</td>
              <td>${escapeHtml(passage.topic)}</td>
              <td>${passage.reading_level}</td>
              <td>${escapeHtml(passage.approval_status)}</td>
              <td>
                <button class="mini" onclick="setPassageStatus(${passage.id}, 'Approved')">Approve</button>
                <button class="mini" onclick="setPassageStatus(${passage.id}, 'Disabled')">Disable</button>
              </td>
            </tr>
          `).join("")}
        </tbody>
      </table>
    </section>
    <section class="panel" style="margin-top:1rem">
      <h2>Managed Topics</h2>
      <p>${data.topics.map((topic) => `<span class="badge">${escapeHtml(topic)}</span>`).join("")}</p>
      <h2>Reading Levels</h2>
      <p>${data.readingLevels.map((level) => `<span class="badge">${escapeHtml(level.name)} ${escapeHtml(level.grades)}</span>`).join("")}</p>
    </section>
  `);
}

async function setPassageStatus(id, approval_status) {
  await api(`/api/admin/passages/${id}`, { method: "PATCH", body: { approval_status } });
  go("adminDashboard");
}
