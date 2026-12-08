'use strict';

// The structure of a site in the Control Panel: a navigation (its items in order, a link added and removed), a
// taxonomy (its terms, a term made and deleted), an asset container (a file uploaded and deleted) and a global set (a
// field changed and saved). What a scenario adds is removed at its end, each by its exact name, and a global it changes
// is put back (statamic-helpers.js).

const { When, Then } = require('@cucumber/cucumber');
const h = require('./statamic-helpers');

/** The rows of a listing as a person reads them. */
async function rows(page) {
  return page.locator('table tbody tr').evaluateAll((trs) => trs.map((r) => r.innerText.replace(/\s+/g, ' ').replace(/^Unchecked /, '').trim()).filter(Boolean));
}

/** The row of a listing whose title cell is this text. */
function row(page, title) {
  return page.locator('table tbody tr').filter({ has: page.locator('a, button, span, div', { hasText: h.exact(title) }) }).first();
}

/**
 * Open a page of a section of the Control Panel ("Navigation", "Taxonomies", "Assets", "Globals") by the title its
 * index links it with, and note its handle for the steps after it.
 */
async function openFrom(world, section, title, pattern) {
  const page = world.page;
  await h.requireControlPanel(world);
  await h.go(page, h.cp(world, section));
  const link = page.locator('main').getByRole('link', { name: h.exact(title) }).first();
  if (!(await link.waitFor({ state: 'visible', timeout: h.WAIT.element }).then(() => true).catch(() => false))) {
    // A section with one container opens it at once (the assets).
    if (pattern.test(page.url())) return new URL(page.url()).pathname;
    const names = await page.locator('main a').evaluateAll((as) => as.map((a) => a.textContent.trim()).filter(Boolean));
    throw h.failure(page, `The control panel's ${section} have no "${title}"; they link: ${[...new Set(names)].slice(0, 12).join(', ') || 'nothing'}`, { hint: 'Name it as its page titles it.' });
  }
  await link.click();
  await page.waitForURL(pattern, { timeout: h.WAIT.request });
  return new URL(page.url()).pathname;
}

/** The handle a step works on, from what the scenario opened, or a message saying what to open. */
function opened(world, key, what) {
  if (!world[key]) throw h.friendly({ message: `No ${what} is open.`, hint: `Open one first: "When I open the "${what === 'navigation' ? 'Main' : what === 'taxonomy' ? 'Topics' : what === 'asset container' ? 'Assets' : 'Settings'}" ${what}".` });
  return world[key];
}

// ---------------------------------------------------------------------------------------------------------------
// Navigation.

/** The items of the navigation tree on the page, in order, as their titles. */
async function navItems(page) {
  // An item's title is the link (an entry) or the label (a link of its own) of its branch; the top level only.
  return page.locator('.tree-node[aria-level="1"]').evaluateAll((nodes) => nodes.map((n) => {
    const title = n.querySelector('.page-tree-branch a, .page-tree-branch .font-medium');
    return (title ? title.textContent : '').replace(/\s+/g, ' ').trim();
  }));
}

/**
 * Open a navigation of the Control Panel by its title ("Main"); the step waits until its tree shows.
 *
 * Example #1: When I open the "Main" navigation
 * Example #2: And I open the "Main" navigation
 * Example #3: When we open the "Main" navigation
 * Example #4: Given I open the "Footer" navigation
 * Example #5: * I open the "Main" navigation
 *
 * Fails with: The control panel's navigation have no "Footer"; they link: Main
 * Hint: Name it as its page titles it.
 */
When(/^(?:I|we) open the "([^"]+)" navigation$/, async function (title) {
  const where = await openFrom(this, 'navigation', title, /\/navigation\/[^/?#]+$/);
  this.stNav = where.split('/').pop();
  await this.page.locator('.tree-node').first().waitFor({ state: 'visible', timeout: h.WAIT.request }).catch(() => {});
});

/**
 * The navigation that is open lists these items, in this order, and no others at its top level.
 *
 * Example #1: Then the navigation should list "Home", "Topics", "The Archive", "About the Creek"
 * Example #2: Then the navigation should list "Home", "Topics"
 * Example #3: And the navigation should list "Home", "Topics", "The Archive", "About the Creek", "Webship test link"
 * Example #4: Then the navigation should list "Home"
 * Example #5: * the navigation should list "Home", "Topics", "The Archive", "About the Creek"
 *
 * Fails with: The navigation lists Home, Topics, The Archive, About the Creek; not About the Creek, Home.
 * Hint: The step names every item of the navigation, in the order of its tree.
 */
Then(/^the navigation should list ((?:"[^"]+"(?:, )?)+)$/, async function (list) {
  const page = this.page;
  opened(this, 'stNav', 'navigation');
  const want = [...list.matchAll(/"([^"]+)"/g)].map((m) => m[1]);
  const got = await h.until(async () => {
    const items = await navItems(page);
    return items.join('|') === want.join('|') ? items : null;
  }, h.WAIT.element) || await navItems(page);
  if (got.join('|') !== want.join('|')) throw h.failure(page, `The navigation lists ${got.join(', ') || 'nothing'}; not ${want.join(', ')}.`, { hint: 'The step names every item of the navigation, in the order of its tree.' });
});

/**
 * Add a link to the navigation that is open (Add Nav Item, its title and its address, Apply) and save the navigation;
 * the step waits for the site's answer. The link is removed at the end of the scenario.
 *
 * Example #1: When I add the link "Webship test link" to "/archive" to the navigation
 * Example #2: When I add the link "Webship docs" to "https://webship.co/docs" to the navigation
 * Example #3: And I add the link "Webship test link" to "/about" to the navigation
 * Example #4: When we add the link "Webship test link" to "/archive" to the navigation
 * Example #5: * I add the link "Webship test link" to "/topics" to the navigation
 *
 * Fails with: The navigation did not save the link "Webship test link" (422).
 * Hint: A link needs a title and an address.
 */
When(/^(?:I|we) add the link "([^"]+)" to "([^"]+)" to the navigation$/, async function (title, url) {
  const page = this.page;
  const nav = opened(this, 'stNav', 'navigation');
  this.stMade.links.push({ nav, title });
  await page.getByRole('button', { name: 'Add Nav Item' }).click();
  await page.locator('#field_tree-page_title').waitFor({ state: 'visible', timeout: h.WAIT.element });
  await page.locator('#field_tree-page_title').fill(title);
  await page.locator('#field_tree-page_url').fill(url);
  await page.locator('.portal-targets').getByRole('button', { name: 'Apply' }).click();
  await page.locator('.tree-node').filter({ hasText: h.exact(title) }).first().waitFor({ state: 'visible', timeout: h.WAIT.element });
  const saved = page.waitForResponse((r) => /\/tree$/.test(new URL(r.url()).pathname) && r.request().method() === 'PATCH', { timeout: h.WAIT.request });
  await page.getByRole('button', { name: 'Save Changes' }).click();
  const r = await saved;
  if (!r.ok()) throw h.failure(page, `The navigation did not save the link "${title}" (${r.status()}).`, { hint: 'A link needs a title and an address.' });
});

/**
 * Remove an item from the navigation that is open (its menu, Remove, confirmed) and save the navigation; only the
 * item goes, an entry it points to stays.
 *
 * Example #1: When I remove "Webship test link" from the navigation
 * Example #2: And I remove "Webship test link" from the navigation
 * Example #3: When we remove "Webship docs" from the navigation
 * Example #4: When I remove "Webship test link" from the navigation
 * Example #5: * I remove "Webship test link" from the navigation
 *
 * Fails with: The navigation has no item "Shop" to remove; it lists: Home, Topics, The Archive, About the Creek
 * Hint: Name the item by its title in the tree.
 */
When(/^(?:I|we) remove "([^"]+)" from the navigation$/, async function (title) {
  const page = this.page;
  const nav = opened(this, 'stNav', 'navigation');
  if (!(await navItems(page)).includes(title)) throw h.failure(page, `The navigation has no item "${title}" to remove; it lists: ${(await navItems(page)).join(', ')}`, { hint: 'Name the item by its title in the tree.' });
  await h.removeLink(page, this, nav, title);
});

// ---------------------------------------------------------------------------------------------------------------
// Taxonomies.

/**
 * Open a taxonomy of the Control Panel by its title ("Topics"); the step waits until its terms are listed.
 *
 * Example #1: When I open the "Topics" taxonomy
 * Example #2: And I open the "Topics" taxonomy
 * Example #3: When we open the "Tags" taxonomy
 * Example #4: Given I open the "Topics" taxonomy
 * Example #5: * I open the "Topics" taxonomy
 *
 * Fails with: The control panel's taxonomies have no "Tags"; they link: Topics
 * Hint: Name it as its page titles it.
 */
When(/^(?:I|we) open the "([^"]+)" taxonomy$/, async function (title) {
  const where = await openFrom(this, 'taxonomies', title, /\/taxonomies\/[^/?#]+$/);
  this.stTaxonomy = where.split('/').pop();
  await this.page.locator('table tbody tr').first().waitFor({ state: 'visible', timeout: h.WAIT.request }).catch(() => {});
});

/**
 * The taxonomy that is open lists a term of this title, or not.
 *
 * Example #1: Then the taxonomy should list the term "Design & making"
 * Example #2: Then the taxonomy should list the term "Webship test topic"
 * Example #3: Then the taxonomy should not list the term "Webship test topic"
 * Example #4: And the taxonomy should list the term "Everyday curiosities"
 * Example #5: * the taxonomy should not list the term "Gardening"
 *
 * Fails with: The taxonomy does not list the term "Gardening"; it lists:
 * Hint: Open the taxonomy first ("When I open the "Topics" taxonomy").
 */
Then(/^the taxonomy should( not)? list the term "([^"]+)"$/, async function (not, title) {
  const page = this.page;
  const taxonomy = opened(this, 'stTaxonomy', 'taxonomy');
  await h.go(page, h.cp(this, `taxonomies/${taxonomy}`));
  await page.locator('table tbody tr').first().waitFor({ state: 'visible', timeout: h.WAIT.request }).catch(() => {});
  const ok = await h.until(async () => ((await row(page, title).count()) > 0) !== Boolean(not), h.WAIT.element);
  if (!ok) throw h.failure(page, not ? `The taxonomy still lists the term "${title}".` : `The taxonomy does not list the term "${title}"; it lists: ${(await rows(page)).join(' | ')}`, { hint: 'Open the taxonomy first ("When I open the "Topics" taxonomy").' });
});

/**
 * Make a term in a taxonomy (its Create Term, the title, the slug the form makes from it, Save & Publish); the step
 * waits for the site's answer. The term is deleted at the end of the scenario.
 *
 * Example #1: When I create the term "Webship test topic" in the "Topics" taxonomy
 * Example #2: And I create the term "Webship second topic" in the "Topics" taxonomy
 * Example #3: When we create the term "Webship test topic" in the "Topics" taxonomy
 * Example #4: When I create the term "Webship test tag" in the "Tags" taxonomy
 * Example #5: * I create the term "Webship test topic" in the "Topics" taxonomy
 *
 * Fails with: The site refused the term "Webship test topic" (422).
 * Hint: A term needs a title and a slug; is there a term of that slug already?
 */
When(/^(?:I|we) create the term "([^"]+)" in the "([^"]+)" taxonomy$/, async function (title, taxonomyTitle) {
  const page = this.page;
  const where = await openFrom(this, 'taxonomies', taxonomyTitle, /\/taxonomies\/[^/?#]+$/);
  this.stTaxonomy = where.split('/').pop();
  this.stMade.terms.push({ taxonomy: this.stTaxonomy, title });
  await page.getByRole('button', { name: 'Create Term' }).or(page.getByRole('link', { name: 'Create Term' })).first().click();
  const field = page.locator('#field_base_title');
  await field.waitFor({ state: 'visible', timeout: h.WAIT.request });
  await field.fill(title);
  const slug = page.locator('#field_base_slug');
  await h.until(async () => (await slug.inputValue()) !== '', h.WAIT.element);
  const saved = page.waitForResponse((r) => new RegExp(`/taxonomies/${this.stTaxonomy}/terms/`).test(r.url()) && r.request().method() === 'POST', { timeout: h.WAIT.request });
  await page.getByRole('button', { name: /^\s*Save/ }).first().click();
  const r = await saved;
  if (!r.ok()) throw h.failure(page, `The site refused the term "${title}" (${r.status()}).`, { hint: 'A term needs a title and a slug; is there a term of that slug already?' });
  await h.noteToasts(this);
});

/**
 * Delete a term of the taxonomy that is open: its row's Delete, confirmed in the Control Panel's own dialog.
 *
 * Example #1: When I delete the term "Webship test topic"
 * Example #2: And I delete the term "Webship second topic"
 * Example #3: When we delete the term "Webship test topic"
 * Example #4: When I delete the term "Webship test tag"
 * Example #5: * I delete the term "Webship test topic"
 *
 * Fails with: The taxonomy has no term "Gardening" to delete; it lists:
 * Hint: Open the taxonomy first, or check the term's title.
 */
When(/^(?:I|we) delete the term "([^"]+)"$/, async function (title) {
  const page = this.page;
  const taxonomy = opened(this, 'stTaxonomy', 'taxonomy');
  await h.go(page, h.cp(this, `taxonomies/${taxonomy}`));
  await page.locator('table tbody tr').first().waitFor({ state: 'visible', timeout: h.WAIT.request }).catch(() => {});
  await deleteRow(this, title, 'term', 'Open the taxonomy first, or check the term\'s title.');
});

/** Delete a row of a listing: its menu's Delete (offered once the menu has loaded its actions), confirmed. */
async function deleteRow(world, title, what, hint) {
  const page = world.page;
  const target = row(page, title);
  if (!(await target.waitFor({ state: 'visible', timeout: h.WAIT.element }).then(() => true).catch(() => false))) {
    throw h.failure(page, `The ${what === 'term' ? 'taxonomy' : 'container'} has no ${what} "${title}" to delete; it lists: ${(await rows(page)).join(' | ')}`, { hint });
  }
  await target.getByRole('button', { name: 'Open dropdown menu' }).click();
  await page.getByRole('menuitem', { name: h.exact('Delete') }).click({ timeout: h.WAIT.element });
  const dialog = page.getByRole('dialog');
  await dialog.waitFor({ state: 'visible', timeout: h.WAIT.element });
  const done = page.waitForResponse((r) => /\/actions$/.test(new URL(r.url()).pathname) && r.request().method() === 'POST', { timeout: h.WAIT.request });
  await dialog.getByRole('button', { name: h.exact('Delete') }).click();
  const r = await done;
  if (!r.ok()) throw h.failure(page, `The control panel refused to delete the ${what} "${title}" (${r.status()}).`, { hint: 'Look at the log of the site.' });
  await dialog.waitFor({ state: 'hidden', timeout: h.WAIT.element }).catch(() => {});
  await h.until(async () => !(await row(page, title).count()), h.WAIT.element);
  await h.noteToasts(world);
}

// ---------------------------------------------------------------------------------------------------------------
// Assets.

/**
 * Open an asset container of the Control Panel by its title ("Assets"); the step waits until its files are listed. A
 * site with one container opens it at once.
 *
 * Example #1: When I open the "Assets" asset container
 * Example #2: And I open the "Assets" asset container
 * Example #3: When we open the "Assets" asset container
 * Example #4: Given I open the "Images" asset container
 * Example #5: * I open the "Assets" asset container
 *
 * Fails with: The control panel's assets have no "Images"; they link:
 * Hint: Name it as its page titles it.
 */
When(/^(?:I|we) open the "([^"]+)" asset container$/, async function (title) {
  const where = await openFrom(this, 'assets', title, /\/assets\/browse\/[^/?#]+/);
  this.stContainer = where.replace(/.*\/assets\/browse\//, '').split('/')[0];
  await this.page.locator('table tbody tr').first().waitFor({ state: 'visible', timeout: h.WAIT.request }).catch(() => {});
});

/**
 * The asset container that is open lists a file of this name, or not.
 *
 * Example #1: Then the assets should list "donut.jpg"
 * Example #2: Then the assets should list "webship-test-image.png"
 * Example #3: Then the assets should not list "webship-test-image.png"
 * Example #4: And the assets should list "idea.jpg"
 * Example #5: * the assets should not list "missing.png"
 *
 * Fails with: The assets do not list "missing.png"; they list:
 * Hint: Open the container first ("When I open the "Assets" asset container"); name the file with its extension.
 */
Then(/^the assets should( not)? list "([^"]+)"$/, async function (not, file) {
  const page = this.page;
  const container = opened(this, 'stContainer', 'asset container');
  await h.go(page, h.cp(this, `assets/browse/${container}`));
  await page.locator('table tbody tr').first().waitFor({ state: 'visible', timeout: h.WAIT.request }).catch(() => {});
  const ok = await h.until(async () => ((await row(page, file).count()) > 0) !== Boolean(not), h.WAIT.element);
  if (!ok) throw h.failure(page, not ? `The assets still list "${file}".` : `The assets do not list "${file}"; they list: ${(await rows(page)).slice(0, 12).join(' | ')}`, { hint: 'Open the container first ("When I open the "Assets" asset container"); name the file with its extension.' });
});

/**
 * Upload a file into the asset container that is open, as its Upload does; the step waits for the site's answer. The
 * file comes from the fixtures folder (worldParameters.fixturesPath, then the pack's own), and is deleted at the end
 * of the scenario.
 *
 * Example #1: When I upload the asset "webship-test-image.png"
 * Example #2: And I upload the asset "webship-test-image.png"
 * Example #3: When we upload the asset "webship-test-image.png"
 * Example #4: When I upload the asset "logo.svg"
 * Example #5: * I upload the asset "webship-test-image.png"
 *
 * Fails with: The site refused the upload of "webship-test-image.png" (422).
 * Hint: The container may not take files of that kind, or that size.
 */
When(/^(?:I|we) upload the asset "([^"]+)"$/, async function (file) {
  const page = this.page;
  const container = opened(this, 'stContainer', 'asset container');
  const source = h.fixture(this, file);
  this.stMade.assets.push({ container, folder: '', file: require('path').basename(source) });
  const input = page.locator('input[type="file"]').first();
  await input.waitFor({ state: 'attached', timeout: h.WAIT.element });
  const answer = page.waitForResponse((r) => /\/assets$/.test(new URL(r.url()).pathname) && r.request().method() === 'POST', { timeout: h.WAIT.request });
  await input.setInputFiles(source);
  const r = await answer;
  if (!r.ok()) throw h.failure(page, `The site refused the upload of "${file}" (${r.status()}).`, { hint: 'The container may not take files of that kind, or that size.' });
});

/**
 * Delete a file of the asset container that is open: its row's Delete, confirmed in the Control Panel's own dialog.
 *
 * Example #1: When I delete the asset "webship-test-image.png"
 * Example #2: And I delete the asset "webship-test-image.png"
 * Example #3: When we delete the asset "webship-test-image.png"
 * Example #4: When I delete the asset "logo.svg"
 * Example #5: * I delete the asset "webship-test-image.png"
 *
 * Fails with: The container has no asset "missing.png" to delete; it lists:
 * Hint: Open the container first, or name the file with its extension.
 */
When(/^(?:I|we) delete the asset "([^"]+)"$/, async function (file) {
  const page = this.page;
  const container = opened(this, 'stContainer', 'asset container');
  await h.go(page, h.cp(this, `assets/browse/${container}`));
  await page.locator('table tbody tr').first().waitFor({ state: 'visible', timeout: h.WAIT.request }).catch(() => {});
  await deleteRow(this, file, 'asset', 'Open the container first, or name the file with its extension.');
});

// ---------------------------------------------------------------------------------------------------------------
// Globals.

/**
 * Open a global set of the Control Panel by its title ("Settings"); the step waits until its form shows.
 *
 * Example #1: When I open the "Settings" globals
 * Example #2: And I open the "Settings" globals
 * Example #3: When we open the "Personality Strings" globals
 * Example #4: Given I open the "Settings" globals
 * Example #5: * I open the "Settings" globals
 *
 * Fails with: The control panel's globals have no "Footer"; they link: Personality Strings, Settings
 * Hint: Name it as its page titles it.
 */
When(/^(?:I|we) open the "([^"]+)" globals$/, async function (title) {
  const where = await openFrom(this, 'globals', title, /\/globals\/[^/?#]+$/);
  this.stGlobals = where.split('/').pop();
  await this.page.locator('.form-group').first().waitFor({ state: 'visible', timeout: h.WAIT.request });
});

/**
 * Change a text field of the global set that is open, by its label, and save the set; the step waits for the site's
 * answer. The value it held is put back at the end of the scenario.
 *
 * Example #1: When I set the global "Site Name" to "Webship creek"
 * Example #2: And I set the global "Site description" to "A site the suite changed."
 * Example #3: When we set the global "Site Name" to "Webship creek"
 * Example #4: When I set the global "Newsletter signup URL" to "https://example.com/signup"
 * Example #5: * I set the global "Site Name" to "Webship creek"
 *
 * Fails with: The global set has no field "Tagline"; it has: Site Name, Personality, Show Signup, Social, Site description
 * Hint: Name the field by its label; the step changes text fields.
 */
When(/^(?:I|we) set the global "([^"]+)" to "([^"]*)"$/, async function (label, value) {
  const page = this.page;
  const set = opened(this, 'stGlobals', 'globals');
  const field = page.getByLabel(h.exact(label)).first();
  if (!(await field.waitFor({ state: 'visible', timeout: h.WAIT.element }).then(() => true).catch(() => false))) {
    const labels = await page.locator('label[for^="field_base_"]').evaluateAll((ls) => ls.filter((l) => /^field_base_[a-z0-9_]+$/.test(l.htmlFor) && !/_\d+(_|$)/.test(l.htmlFor)).map((l) => l.textContent.trim()));
    throw h.failure(page, `The global set has no field "${label}"; it has: ${labels.join(', ')}`, { hint: 'Name the field by its label; the step changes text fields.' });
  }
  this.stMade.globals.push({ set, label, value: await field.inputValue() });
  await field.fill(value);
  const saved = page.waitForResponse((r) => /\/variables$/.test(new URL(r.url()).pathname) && r.request().method() === 'PATCH', { timeout: h.WAIT.request });
  await page.getByRole('button', { name: /^\s*Save\s*$/ }).click();
  const r = await saved;
  if (!r.ok()) throw h.failure(page, `The site refused to save the global "${label}" (${r.status()}).`, { hint: 'Look at what the form says under the field.' });
  await h.noteToasts(this);
});

/**
 * A text field of the global set that is open holds this value (the set read again from the site).
 *
 * Example #1: Then the global "Site Name" should read "Starter's Creek"
 * Example #2: Then the global "Site Name" should read "Webship creek"
 * Example #3: And the global "Newsletter signup URL" should read ""
 * Example #4: Then the global "Site description" should read "A site the suite changed."
 * Example #5: * the global "Site Name" should read "Starter's Creek"
 *
 * Fails with: The global "Site Name" reads "Starter's Creek", not "Webship river".
 * Hint: Open the global set first ("When I open the "Settings" globals").
 */
Then(/^the global "([^"]+)" should read "([^"]*)"$/, async function (label, value) {
  const page = this.page;
  const set = opened(this, 'stGlobals', 'globals');
  await h.go(page, h.cp(this, `globals/${set}`));
  const field = page.getByLabel(h.exact(label)).first();
  if (!(await field.waitFor({ state: 'visible', timeout: h.WAIT.request }).then(() => true).catch(() => false))) throw h.failure(page, `The global set has no field "${label}".`, { hint: 'Name the field by its label.' });
  const got = await field.inputValue();
  if (got !== value) throw h.failure(page, `The global "${label}" reads "${got}", not "${value}".`, { hint: 'Open the global set first ("When I open the "Settings" globals").' });
});
