// ReadQuest auth bundle.
function home() {
  if (document.body.dataset.route === "home" && document.querySelector("#page")?.children.length) {
    renderTopbar();
    return;
  }
  setView(`
    <section class="hero">
      <div>
        <h1>ReadQuest</h1>
        <p>Students read safe passages, answer skill-building questions, write book reports, and give parents a clear view of reading progress.</p>
        <div class="actions">
          <button class="primary" onclick="go('parentSignup')">Start as Parent</button>
          <button class="secondary" onclick="go('childLogin')">Child Login</button>
        </div>
      </div>
      <div class="hero-art" role="img" aria-label="A cozy reading space">
        <div class="trail">
          <span>Read</span><span>Think</span><span>Answer</span><span>Review</span><span>Report</span><span>Grow</span>
        </div>
      </div>
    </section>
  `);
}

function authForm(type) {
  const routeByType = {
    signup: "parentSignup",
    parent: "parentLogin",
    child: "childLogin",
    admin: "adminLogin"
  };
  if (document.body.dataset.route === routeByType[type] && document.querySelector("#page form")) {
    renderTopbar();
    return;
  }
  const isSignup = type === "signup";
  const isAdmin = type === "admin";
  const title = isSignup ? "Parent Signup" : isAdmin ? "Admin Login" : type === "child" ? "Child Login" : "Parent Login";
  const fields = isSignup
    ? `
      <label class="field">Name<input id="name" autocomplete="name" /></label>
      <label class="field">Email<input id="email" type="email" autocomplete="email" /></label>
      <label class="field">Password<input id="password" type="password" autocomplete="new-password" minlength="8" /></label>
      <div class="requirements" aria-label="Parent password requirements">
        <strong>Password must include:</strong>
        <ul>
          ${parentPasswordRequirements.map((item) => `<li>${item}</li>`).join("")}
        </ul>
      </div>`
    : type === "child"
      ? `
      <label class="field">Username<input id="username" autocomplete="username" /></label>
      <label class="field">Password<input id="password" type="password" autocomplete="current-password" /></label>`
      : `
      <label class="field">Email<input id="email" type="email" autocomplete="email" value="${isAdmin ? "admin@readquest.local" : ""}" /></label>
      <label class="field">Password<input id="password" type="password" autocomplete="current-password" value="${isAdmin ? "admin123" : ""}" /></label>`;

  setView(`
    <form class="form" onsubmit="submitAuth(event, '${type}')">
      <h2>${title}</h2>
      <p class="muted">${isAdmin ? "Demo admin: admin@readquest.local / admin123" : "Parent accounts control child accounts and reading settings. Child accounts never need email."}</p>
      ${fields}
      <button class="primary" type="submit">${title}</button>
      <p id="formError" class="error"></p>
    </form>
  `);
}

const parentSignup = () => authForm("signup");
const parentLogin = () => authForm("parent");
const childLogin = () => authForm("child");
const adminLogin = () => authForm("admin");

async function submitAuth(event, type) {
  event.preventDefault();
  const error = document.querySelector("#formError");
  error.textContent = "";
  try {
    if (type === "signup") {
      const passwordMessage = parentPasswordMessage(value("password") || "");
      if (passwordMessage) {
        error.textContent = passwordMessage;
        return;
      }
    }
    const body = type === "signup"
      ? { name: value("name"), email: value("email"), password: value("password") }
      : type === "child"
        ? { username: value("username"), password: value("password") }
        : { email: value("email"), password: value("password") };
    const path = type === "signup" ? "/api/parent/signup" : type === "child" ? "/api/child/login" : type === "admin" ? "/api/admin/login" : "/api/parent/login";
    await api(path, { method: "POST", body });
    state.me = await api("/api/me");
    go(state.me.role === "parent" ? "parentDashboard" : state.me.role === "child" ? "childDashboard" : "adminDashboard");
  } catch (err) {
    error.textContent = err.message;
  }
}

function parentPasswordMessage(password) {
  if (password.length < 8) return "Password must be at least 8 characters.";
  if (!/[A-Z]/.test(password)) return "Password must include at least 1 capital letter.";
  if (!/[a-z]/.test(password)) return "Password must include at least 1 lowercase letter.";
  if (!/[0-9]/.test(password)) return "Password must include at least 1 number.";
  if (!/[^A-Za-z0-9]/.test(password)) return "Password must include at least 1 special character.";
  return "";
}

function value(id) {
  return document.querySelector(`#${id}`)?.value.trim();
}

function rawValue(id) {
  return document.querySelector(`#${id}`)?.value || "";
}

async function logout() {
  await api("/api/logout", { method: "POST" });
  state.me = null;
  state.dashboard = null;
  go("home");
}

async function loadParentDashboard() {
  state.dashboard = await api("/api/parent/dashboard");
  return state.dashboard;
}
