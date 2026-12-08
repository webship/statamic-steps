'use strict';

// Shared helpers for the step files of this pack.
//
// Not a step file: it registers no step definitions, only hooks: one that lets every page note the messages the
// Control Panel shows (its toasts, which leave after two seconds), and one that removes at the end of a scenario what
// the scenario made (entries, terms, assets, navigation links), each by its exact name, and puts back a global value
// it changed. It holds what the steps share, and what a project can require for steps of its own: the settings
// (worldParameters), the users registry, signing in with a session kept per account, the waits on the Control Panel's
// own signals, and the masking of every secret.
//
// The waits: the Control Panel is a single-page app. It names the signed-in user in its own configuration
// (`Statamic.$config.get('user')`), loads its listings as JSON, and saves a form with one request whose answer a step
// waits for; a field it fills by itself (a slug made from the title) is waited for by its value. Never the clock.

const { Before, After } = require('@cucumber/cucumber');
const fs = require('fs');
const path = require('path');
const webship = require('webship-js/tests/step-definitions/webship');

// The scenario that runs now: a failure's whole text is masked.
let current = null;

// The budget of a step that sends the sign-in form: it may wait out the Control Panel's limit of four sign-ins a
// minute (an address that sends more is told to wait up to a minute).
const SIGN_IN_TIMEOUT = 120000;

// The budgets of the waits (milliseconds): each is a ceiling, not a pause.
// The step timeout is webship-js's (45 s): a step's waits stay well within it.
const WAIT = { element: 10000, request: 20000, page: 30000 };

// The sessions of the accounts, by handle, for the run: an account goes through the sign-in form once, and its
// session's cookies are put back after that.
const sessions = new Map();

/** webship-js's failure, its whole message masked. */
function failure(page, message, options) {
  const e = webship.failure(page, message, options);
  if (current && e && e.message) e.message = hide(current, e.message);
  return e;
}

/** webship-js's friendly error (a mistake in the feature or the configuration), its whole message masked. */
function friendly(options) {
  const e = webship.friendly(options);
  if (current && e && e.message) e.message = hide(current, e.message);
  return e;
}

/** Every secret taken out of a text: the passwords of the registry. */
function hide(world, text) {
  let out = String(text === undefined || text === null ? '' : text);
  for (const s of (world && world.stSecrets) || []) if (s && s.length >= 6) out = out.split(s).join('…');
  return out;
}

/** The site's address, the launch URL of cucumber.js, without a trailing slash. */
function base(world) {
  const url = (world.parameters && world.parameters.launchUrl) || '';
  if (!url) throw friendly({ message: 'No launch URL is set, so the site has no address.', hint: 'Set worldParameters.launchUrl in cucumber.js, or LAUNCH_URL in the environment.' });
  return String(url).replace(/\/+$/, '');
}

/**
 * The settings of the pack in worldParameters: `cpPath` (the address of the Control Panel, "/cp" by default),
 * `manager` (the handle of the users registry that removes what a scenario made, "administrator") and `fixturesPath`
 * (the folder of the files a scenario uploads, "tests/fixtures").
 */
function settings(world) {
  const p = world.parameters || {};
  return {
    cpPath: `/${String(p.cpPath || '/cp').replace(/^\/+|\/+$/g, '')}`,
    manager: p.manager || 'administrator',
    fixturesPath: p.fixturesPath || 'tests/fixtures',
  };
}

/** An address of the Control Panel. */
function cp(world, rest = '') {
  return `${base(world)}${settings(world).cpPath}${rest ? `/${String(rest).replace(/^\/+/, '')}` : ''}`;
}

/** An account of the users registry (worldParameters.users) by its handle; its password is noted as a secret. */
function resolveUser(world, handle) {
  const users = (world.parameters && world.parameters.users) || {};
  const user = users[handle];
  if (!user) {
    throw friendly({ message: `The users registry has no account "${handle}".`, hint: `Add it to worldParameters.users in cucumber.js; it has ${Object.keys(users).map((u) => `"${u}"`).join(', ') || 'none'}.` });
  }
  const email = user.email || user.username;
  if (!email || !user.password) throw friendly({ message: `The account "${handle}" of the users registry has no e-mail address or password.`, hint: 'Give it both in worldParameters.users: the Control Panel signs in with the e-mail address.' });
  if (!world.stSecrets.includes(user.password)) world.stSecrets.push(user.password);
  return { email, password: user.password };
}

/** Escape a text for a regular expression. */
function escape(text) {
  return String(text).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/** A regular expression that matches a whole text, its whitespace folded. */
function exact(text) {
  return new RegExp(`^\\s*${escape(text).replace(/\s+/g, '\\s+')}\\s*$`);
}

/** Wait until fn() gives a truthy value (polled every 100 ms within the budget); returns the last value. */
async function until(fn, budget = WAIT.element) {
  const end = Date.now() + budget;
  let value;
  for (;;) {
    try { value = await fn(); } catch (e) { value = undefined; }
    if (value || Date.now() > end) return value;
    await new Promise((r) => setTimeout(r, 100));
  }
}

/** A page's or an element's text, its whitespace folded. */
async function text(locator) {
  return (await locator.innerText().catch(() => '')).replace(/\s+/g, ' ').trim();
}

/** The address of a page of the site, from a path ("/about") or a whole address. */
function siteUrl(world, where) {
  return /^https?:/.test(where) ? where : `${base(world)}/${String(where).replace(/^\/+/, '')}`;
}

/** Open an address and wait until its document has loaded. A page that asks before it is left is left. */
async function go(page, url) {
  for (let i = 0; ; i += 1) {
    try {
      return await page.goto(url, { waitUntil: 'domcontentloaded', timeout: WAIT.page });
    } catch (e) {
      // A redirect of the site's own (the sign-in page sends on) cuts the first navigation short.
      if (i >= 2 || !/ERR_ABORTED|interrupted/i.test(e.message)) throw e;
    }
  }
}

/** Who the Control Panel page is signed in as (its own configuration names the user), or '' for none. */
async function whoAmI(page) {
  return page.evaluate(() => {
    try {
      const user = window.Statamic && window.Statamic.$config && window.Statamic.$config.get('user');
      return (user && user.email) || '';
    } catch (e) {
      return '';
    }
  }).catch(() => '');
}

/** Forget the browser's session for the site: a visitor. */
async function dropSession(world) {
  const host = new URL(base(world)).hostname;
  await world.page.context().clearCookies({ domain: host }).catch(async () => {
    // An older Playwright has no filter: take the site's cookies out one by one.
    const keep = (await world.page.context().cookies()).filter((c) => !host.endsWith(c.domain.replace(/^\./, '')));
    await world.page.context().clearCookies();
    if (keep.length) await world.page.context().addCookies(keep);
  });
  world.stSignedIn = '';
}

/** Fill in the sign-in form of the Control Panel with an e-mail address and a password, and send it. It asserts nothing. */
async function submitSignIn(world, email, password, page = world.page) {
  await go(page, cp(world, 'auth/login'));
  const field = page.locator('input[name="email"]');
  await field.waitFor({ state: 'visible', timeout: WAIT.element }).catch(() => {
    throw failure(page, 'The sign-in page shows no sign-in form.', { hint: 'Sign out first ("Given I am not logged in"); a signed-in browser is sent past the form.' });
  });
  // The Control Panel lets an address send its sign-in form four times a minute; past that it answers 429 with the
  // seconds to wait (Retry-After). The step waits them once and sends the form again.
  for (let attempt = 0; ; attempt += 1) {
    await field.fill(email);
    await page.locator('input[name="password"]').fill(password);
    const sent = page.waitForResponse((r) => /\/auth\/login$/.test(new URL(r.url()).pathname) && r.request().method() === 'POST', { timeout: WAIT.request }).catch(() => null);
    await page.getByRole('button', { name: /^\s*Continue\s*$/ }).click();
    const answer = await sent;
    if (!answer || answer.status() !== 429 || attempt > 0) break;
    const wait = Math.min(Number(answer.headers()['retry-after']) || 60, 65);
    await new Promise((r) => setTimeout(r, (wait + 1) * 1000));
    await go(page, cp(world, 'auth/login'));
    await field.waitFor({ state: 'visible', timeout: WAIT.element });
  }
  // The form sends the browser on to the dashboard, or stays and says why.
  await until(async () => /\/auth\/login/.test(page.url()) === false || (await signInMessage(page)), WAIT.request);
  await page.waitForLoadState('domcontentloaded').catch(() => {});
}

/** The message the sign-in form shows after a refusal, or ''. */
async function signInMessage(page) {
  return page.evaluate(() => {
    const m = (document.body ? document.body.innerText : '').match(/[^\n]*(do not match our records|too many login attempts|is required|must be a valid)[^\n]*/i);
    return m ? m[0].trim() : '';
  }).catch(() => '');
}

/**
 * Sign in with an account of the users registry: the first time in a run through the form, after that by putting its
 * session back. Either way the Control Panel must then name that account as its user.
 */
async function signInAs(world, handle) {
  const page = world.page;
  const user = resolveUser(world, handle);
  if (world.stSignedIn === handle && (await whoAmI(page)) === user.email) return;
  await dropSession(world);
  const kept = sessions.get(handle);
  if (kept) {
    await page.context().addCookies(kept);
    await go(page, cp(world, 'dashboard')).catch(() => {});
    if ((await until(() => whoAmI(page), WAIT.element)) === user.email) { world.stSignedIn = handle; return; }
    sessions.delete(handle);
    await dropSession(world);
  }
  await submitSignIn(world, user.email, user.password);
  const who = await until(() => whoAmI(page), WAIT.request);
  if (who !== user.email) {
    const said = await signInMessage(page);
    throw failure(page, `The "${handle}" user could not sign in${said ? `: ${said}` : '.'}`, { hint: `Check its e-mail address and password in worldParameters.users; the build of the site makes the account "${user.email}".` });
  }
  const host = new URL(base(world)).hostname;
  sessions.set(handle, (await page.context().cookies()).filter((c) => host.endsWith(c.domain.replace(/^\./, ''))));
  world.stSignedIn = handle;
}

/** The Control Panel must be open and signed in, or the step says what to do first. */
async function requireControlPanel(world) {
  // A page of the site, not of the Control Panel: back to the Control Panel, whose session the browser may still have.
  if (!(await whoAmI(world.page))) {
    await go(world.page, cp(world, 'dashboard'));
    await until(() => whoAmI(world.page), WAIT.element);
  }
  if (!(await whoAmI(world.page))) {
    throw failure(world.page, 'The browser is not on a signed-in page of the control panel.', { hint: 'Sign in first: "Given I am a logged in user with the "administrator" user".' });
  }
}

/**
 * A call of the Control Panel's own JSON endpoints, made from a signed-in page as its own scripts make one (its CSRF
 * token); an answer that is not 2xx becomes an error.
 */
async function cpRequest(page, method, url, body) {
  const answer = await page.evaluate(async ({ method, url, body }) => {
    const headers = { Accept: 'application/json', 'X-Requested-With': 'XMLHttpRequest' };
    if (body) headers['Content-Type'] = 'application/json';
    const token = window.Statamic && window.Statamic.$config ? window.Statamic.$config.get('csrfToken') : '';
    if (token) headers['X-CSRF-TOKEN'] = token;
    const r = await fetch(url, { method, headers, body: body ? JSON.stringify(body) : undefined, credentials: 'same-origin' });
    let json = null;
    try { json = await r.json(); } catch (e) { json = null; }
    return { status: r.status, json };
  }, { method, url, body });
  if (answer.status < 200 || answer.status >= 300) throw new Error(`${method} ${url}: ${answer.status}`);
  return answer.json;
}

/** The messages (toasts) the Control Panel showed on this page since it loaded, as each page notes them. */
async function toasts(page) {
  return page.evaluate(() => (window.__webshipToasts || []).slice()).catch(() => []);
}

/** The text a scenario's world keeps of the messages a step saw: the page's own notes, kept across navigations. */
async function noteToasts(world) {
  for (const t of await toasts(world.page)) if (!world.stToasts.includes(t)) world.stToasts.push(t);
  return world.stToasts;
}

/** A file a scenario uploads, by its name: the project's fixtures folder first, then the pack's own. */
function fixture(world, name) {
  const places = [path.resolve(settings(world).fixturesPath, name), path.resolve(__dirname, '..', 'fixtures', name)];
  const found = places.find((p) => fs.existsSync(p));
  if (!found) throw friendly({ message: `There is no file "${name}" to upload.`, hint: `Put it in ${settings(world).fixturesPath} (worldParameters.fixturesPath); the pack ships webship-test-image.png.` });
  return found;
}

/**
 * Work as the manager (worldParameters.manager) in a browser context of its own, signed in to the Control Panel, for
 * the removal of what a scenario made: the scenario's own browser and session are left as they are.
 */
async function asManager(world, fn) {
  const user = resolveUser(world, settings(world).manager);
  const context = await world.page.context().browser().newContext({ ignoreHTTPSErrors: true });
  try {
    const page = await context.newPage();
    const handle = settings(world).manager;
    // The manager's session of the run, when it has one: the Control Panel limits how often an address may sign in.
    if (sessions.has(handle)) {
      await context.addCookies(sessions.get(handle));
      await go(page, cp(world, 'dashboard'));
    }
    if ((await until(() => whoAmI(page), WAIT.element)) !== user.email) {
      await submitSignIn(world, user.email, user.password, page);
      if ((await until(() => whoAmI(page), WAIT.request)) !== user.email) throw new Error(`the manager could not sign in: ${(await signInMessage(page)) || 'no message'}`);
      const host = new URL(base(world)).hostname;
      sessions.set(handle, (await context.cookies()).filter((c) => host.endsWith(c.domain.replace(/^\./, ''))));
    }
    return await fn(page, user);
  } finally {
    await context.close().catch(() => {});
  }
}

// A note of every message (toast) the Control Panel shows, on every page of the scenario's browser: they leave after
// two seconds, sooner than a step after the one that caused them may look.
const TOAST_WATCH = `(() => {
  window.__webshipToasts = [];
  // Its two kinds of message: the toasts of its status region (.toasted) and those of its newer toaster.
  const scan = () => document.querySelectorAll('.toasted, [data-sonner-toast]').forEach((el) => {
    const t = (el.innerText || el.textContent || '').replace(/[×✕]/g, '').replace(/\\s+/g, ' ').trim();
    if (t && !window.__webshipToasts.includes(t)) window.__webshipToasts.push(t);
  });
  let queued = false;
  const watch = () => new MutationObserver(() => {
    if (queued) return;
    queued = true;
    setTimeout(() => { queued = false; scan(); }, 30);
  }).observe(document.documentElement, { childList: true, subtree: true, characterData: true });
  if (document.documentElement) watch(); else document.addEventListener('DOMContentLoaded', watch);
})();`;

Before(async function () {
  current = this;
  this.stSecrets = [];
  this.stSignedIn = '';
  this.stToasts = [];
  // What the scenario made or changed, put back after it.
  this.stMade = { entries: [], terms: [], assets: [], links: [], globals: [] };
  if (this.page && !this.page.context().stWatching) {
    this.page.context().stWatching = true;
    await this.page.context().addInitScript(TOAST_WATCH).catch(() => {});
  }
  // A form with changes asks before it is left ("beforeunload"): a step that leaves it means to.
  if (this.page && !this.page.stLeaving) {
    this.page.stLeaving = true;
    this.page.on('dialog', (d) => { if (d.type() === 'beforeunload') d.accept().catch(() => {}); });
  }
});

/** Remove the navigation link of this title from a navigation, as a person does, and save the navigation. */
async function removeLink(page, world, nav, title) {
  await go(page, cp(world, `navigation/${nav}`));
  const node = page.locator('.tree-node').filter({ hasText: exact(title) });
  if (!(await until(async () => (await page.locator('.tree-node').count()) > 0, WAIT.element))) return;
  if (!(await node.count())) return;
  await node.first().getByRole('button', { name: 'Open dropdown menu' }).click();
  await page.getByRole('menuitem', { name: 'Remove' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Remove' }).click();
  const saved = page.waitForResponse((r) => /\/tree$/.test(new URL(r.url()).pathname) && r.request().method() === 'PATCH', { timeout: WAIT.request });
  await page.getByRole('button', { name: 'Save Changes' }).click();
  await saved;
}

After(async function () {
  const made = this.stMade;
  if (!made || !this.page) return;
  const count = made.entries.length + made.terms.length + made.assets.length + made.links.length + made.globals.length;
  if (!count) return;
  await asManager(this, async (page) => {
    await go(page, cp(this, 'dashboard'));
    for (const { collection, title } of made.entries) {
      const found = await cpRequest(page, 'GET', `${cp(this, `collections/${collection}/entries`)}?search=${encodeURIComponent(title)}&perPage=100`);
      for (const e of ((found && found.data) || []).filter((d) => d.title === title)) {
        await cpRequest(page, 'POST', cp(this, `collections/${collection}/entries/actions`), { action: 'delete', context: { collection }, selections: [e.id], values: [] });
      }
    }
    for (const { taxonomy, title } of made.terms) {
      const found = await cpRequest(page, 'GET', `${cp(this, `taxonomies/${taxonomy}/terms`)}?search=${encodeURIComponent(title)}&perPage=100`);
      for (const t of ((found && found.data) || []).filter((d) => d.title === title)) {
        await cpRequest(page, 'POST', cp(this, `taxonomies/${taxonomy}/terms/actions`), { action: 'delete', context: { taxonomy }, selections: [t.id], values: [] });
      }
    }
    for (const { container, folder, file } of made.assets) {
      const found = await cpRequest(page, 'GET', `${cp(this, `assets/browse/folders/${container}/${folder || ''}`)}?search=${encodeURIComponent(file)}`).catch(() => null);
      for (const a of ((found && found.data) || []).filter((d) => d.basename === file)) {
        await cpRequest(page, 'POST', cp(this, 'assets/actions'), { action: 'delete', context: { container, folder: '/' }, selections: [a.id], values: [] });
      }
    }
    for (const { nav, title } of made.links) await removeLink(page, this, nav, title);
    // A global put back as a person does it: its page, its field, Save.
    for (const { set, label, value } of made.globals.reverse()) {
      await go(page, cp(this, `globals/${set}`));
      const field = page.getByLabel(exact(label)).first();
      await field.waitFor({ state: 'visible', timeout: WAIT.element });
      if ((await field.inputValue()) === value) continue;
      await field.fill(value);
      const saved = page.waitForResponse((r) => /\/variables$/.test(new URL(r.url()).pathname) && r.request().method() === 'PATCH', { timeout: WAIT.request });
      await page.getByRole('button', { name: /^\s*Save\s*$/ }).click();
      await saved;
    }
  });
});

module.exports = {
  WAIT, SIGN_IN_TIMEOUT, sessions, failure, friendly, hide, base, settings, cp, resolveUser, escape, exact, until, text, siteUrl, go, whoAmI,
  dropSession, submitSignIn, signInMessage, signInAs, requireControlPanel, cpRequest, toasts, noteToasts, fixture,
  asManager, removeLink,
};
