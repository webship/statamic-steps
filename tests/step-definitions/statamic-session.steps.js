'use strict';

// Session step definitions: signing in to the Control Panel with the users registry, the sign-in form and its
// refusal, signing out, who the session is, and the messages the Control Panel shows.
//
// The other step files: statamic-content.steps.js (collections and entries, the rich text and the sets of a field),
// statamic-structure.steps.js (navigation, taxonomies, assets, globals) and statamic-site.steps.js (the front end).

const { Given, When, Then } = require('@cucumber/cucumber');
const h = require('./statamic-helpers');

/**
 * Sign in to the Control Panel with an account of the users registry in cucumber.js (`worldParameters.users`), by its
 * handle, and make sure the session is that account's. The first time in a run the account goes through the sign-in
 * form; after that its session is put back.
 *
 * Example #1: Given I am a logged in user with the "administrator" user
 * Example #2: Given we are a logged in user with the "administrator" user
 * Example #3: And I am a logged in user with the "administrator" user
 * Example #4: When I am a logged in user with the "administrator" user
 * Example #5: Given I am a logged in user with the "editor" user
 *
 * Fails with: The "administrator" user could not sign in: These credentials do not match our records.
 * Hint: Check its e-mail address and password in worldParameters.users; the build of the site makes the account "administrator@example.com".
 */
Given(/^(I am|we are) a logged in user with the "([^"]*)" user$/, { timeout: h.SIGN_IN_TIMEOUT }, async function (pronounCase, handle) {
  await h.signInAs(this, handle);
});

/**
 * Sign in through the form with the e-mail address and the password of an account of the users registry, and assert
 * nothing: the step to use when the scenario is about the sign-in itself.
 *
 * Example #1: When I log in with the "administrator" user
 * Example #2: When we log in with the "administrator" user
 * Example #3: And I log in with the "administrator" user
 * Example #4: When log in with the "administrator" user
 * Example #5: When I log in with the "editor" user
 *
 */
When(/^(I |we )*log in with the "([^"]*)" user$/, { timeout: h.SIGN_IN_TIMEOUT }, async function (pronounCase, handle) {
  const user = h.resolveUser(this, handle);
  await h.dropSession(this);
  await h.submitSignIn(this, user.email, user.password);
  // A session that signed in is kept for the steps after it, as "I am a logged in user with ..." keeps one.
  if ((await h.until(() => h.whoAmI(this.page), h.WAIT.element)) === user.email) {
    const host = new URL(h.base(this)).hostname;
    h.sessions.set(handle, (await this.page.context().cookies()).filter((c) => host.endsWith(c.domain.replace(/^\./, ''))));
    this.stSignedIn = handle;
  }
});

/**
 * Fill in the sign-in form with an e-mail address and a password as typed in the step, and send it. It asserts
 * nothing.
 *
 * Example #1: When I log in as "administrator@example.com" with the password "not-the-right-password"
 * Example #2: When I log in as "nobody@example.com" with the password "whatever"
 * Example #3: When we log in as "administrator@example.com" with the password "wrong"
 * Example #4: And I log in as "editor@example.org" with the password "x"
 * Example #5: When log in as "administrator@example.com" with the password "wrong-password"
 *
 */
When(/^(I |we )*log in as "([^"]*)" with the password "([^"]*)"$/, { timeout: h.SIGN_IN_TIMEOUT }, async function (pronounCase, email, password) {
  await h.dropSession(this);
  await h.submitSignIn(this, email, password);
});

/**
 * Forget the browser's session for the site: a visitor.
 *
 * Example #1: Given I am not logged in
 * Example #2: Given we are not logged in
 * Example #3: And I am not logged in
 * Example #4: When I am not logged in
 * Example #5: Given I am not logged in
 *
 */
Given(/^(I am|we are) not logged in$/, async function (pronounCase) {
  await h.dropSession(this);
});

/**
 * The Control Panel is signed in as this account of the users registry: its own configuration names it as the user.
 *
 * Example #1: Then I should be logged in with the "administrator" user
 * Example #2: And I should be logged in with the "administrator" user
 * Example #3: Then we should be logged in with the "administrator" user
 * Example #4: And we should be logged in with the "administrator" user
 * Example #5: Then I should be logged in with the "editor" user
 *
 * Fails with: The control panel is signed in as nobody, not as the "administrator" user (administrator@example.com).
 * Hint: Sign in first, or read what the sign-in form says.
 */
Then(/^(I|we) should be logged in with the "([^"]*)" user$/, async function (pronoun, handle) {
  const page = this.page;
  const user = h.resolveUser(this, handle);
  const who = await h.until(() => h.whoAmI(page), h.WAIT.request);
  if (who !== user.email) {
    const said = await h.signInMessage(page);
    throw h.failure(page, `The control panel is signed in as ${who ? `"${who}"` : 'nobody'}, not as the "${handle}" user (${user.email})${said ? `; the sign-in form says: ${said}` : ''}.`, { hint: 'Sign in first, or read what the sign-in form says.' });
  }
});

/**
 * Sign out of the Control Panel: "Sign out" in its user menu; the step waits until the sign-in form shows.
 *
 * Example #1: When I sign out of the control panel
 * Example #2: And I sign out of the control panel
 * Example #3: When we sign out of the control panel
 * Example #4: Then I sign out of the control panel
 * Example #5: * we sign out of the control panel
 *
 * Fails with: Nobody is signed in to the control panel: it shows no user menu.
 * Hint: Sign in first.
 */
When(/^(?:I|we) sign out of the control panel$/, async function () {
  const page = this.page;
  if (!(await h.whoAmI(page))) await h.go(page, h.cp(this, 'dashboard'));
  const menu = page.getByRole('button', { name: 'User Menu' });
  if (!(await h.whoAmI(page)) || !(await menu.isVisible().catch(() => false))) {
    throw h.failure(page, 'Nobody is signed in to the control panel: it shows no user menu.', { hint: 'Sign in first.' });
  }
  await menu.click();
  await page.getByRole('menuitem', { name: /^\s*Sign out\s*$/ }).click();
  await page.locator('input[name="email"]').waitFor({ state: 'visible', timeout: h.WAIT.request }).catch(() => {});
  // The session signed out is over: a later sign-in goes through the form again.
  if (this.stSignedIn) h.sessions.delete(this.stSignedIn);
  this.stSignedIn = '';
});

/**
 * The browser is signed out: the Control Panel sends it to its sign-in form, and names no user.
 *
 * Example #1: Then I should be signed out of the control panel
 * Example #2: And I should be signed out of the control panel
 * Example #3: Then we should be signed out of the control panel
 * Example #4: And we should be signed out of the control panel
 * Example #5: * I should be signed out of the control panel
 *
 * Fails with: The control panel still has a signed-in browser ("administrator@example.com").
 * Hint: Sign out first: "When I sign out of the control panel".
 */
Then(/^(?:I|we) should be signed out of the control panel$/, async function () {
  const page = this.page;
  await h.go(page, h.cp(this, 'dashboard'));
  await page.locator('input[name="email"]').waitFor({ state: 'visible', timeout: h.WAIT.element }).catch(() => {});
  const who = await h.whoAmI(page);
  const form = await page.locator('input[name="email"]').isVisible().catch(() => false);
  if (who || !form) throw h.failure(page, `The control panel still has a signed-in browser${who ? ` ("${who}")` : ''}.`, { hint: 'Sign out first: "When I sign out of the control panel".' });
});

/**
 * The Control Panel refuses to sign in an account with a wrong password: its sign-in form stays, says so, and names
 * no user. The wrong password is made by the step (never a real one). The account is a handle of the users registry
 * or an e-mail address.
 *
 * Example #1: Then the control panel should refuse "administrator" with a wrong password
 * Example #2: And the control panel should refuse "administrator" with a wrong password
 * Example #3: Then the control panel should refuse "nobody@example.com" with a wrong password
 * Example #4: And the control panel should refuse "editor@example.org" with a wrong password
 * Example #5: * the control panel should refuse "administrator" with a wrong password
 *
 * Fails with: The control panel did not refuse "administrator" with a wrong password, as it should
 * Hint: The sign-in form says "These credentials do not match our records." for a wrong one.
 */
Then(/^the control panel should refuse "([^"]+)" with a wrong password$/, { timeout: h.SIGN_IN_TIMEOUT }, async function (login) {
  const page = this.page;
  const users = (this.parameters && this.parameters.users) || {};
  const email = users[login] ? (users[login].email || users[login].username) : login;
  await h.dropSession(this);
  await h.submitSignIn(this, email, `Wrong-${Date.now().toString(36)}-password`);
  const said = await h.until(() => h.signInMessage(page), h.WAIT.request);
  const who = await h.whoAmI(page);
  if (who || !/do not match|invalid|incorrect/i.test(said || '')) {
    throw h.failure(page, `The control panel did not refuse "${login}" with a wrong password, as it should${who ? `: it is signed in as "${who}"` : ''}.`, { hint: 'The sign-in form says "These credentials do not match our records." for a wrong one.' });
  }
});

/**
 * The Control Panel showed this message (a toast) since the scenario began: its own word that an action was done
 * ("Entry published", "Item deleted"). The toasts leave after two seconds, so every page of the scenario notes them.
 *
 * Example #1: Then the control panel should say "Entry published"
 * Example #2: And the control panel should say "Item deleted"
 * Example #3: Then the control panel should say "Saved"
 * Example #4: And the control panel should say "Entry published"
 * Example #5: * the control panel should say "Item deleted"
 *
 * Fails with: The control panel did not say "Entry unpublished"; it said: Entry published
 * Hint: Its messages are short-lived: the step reads the ones every page of the scenario noted.
 */
Then(/^the control panel should say "([^"]+)"$/, async function (message) {
  const said = await h.until(async () => {
    const all = await h.noteToasts(this);
    return all.some((t) => t.toLowerCase().includes(message.toLowerCase())) ? all : null;
  }, h.WAIT.element);
  if (!said) {
    const all = await h.noteToasts(this);
    throw h.failure(this.page, `The control panel did not say "${message}"; it said: ${all.join(' | ') || 'nothing'}`, { hint: 'Its messages are short-lived: the step reads the ones every page of the scenario noted.' });
  }
});
