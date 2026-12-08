'use strict';

// Collections and entries in the Control Panel: a collection's listing, a new entry (its title, its rich text, the
// Published switch, the save), an entry opened to edit, the row actions of the listing (publish, unpublish, delete,
// each confirmed as the Control Panel asks), the rich text and the sets of a field as the entry form shows them. An
// entry a scenario makes is deleted at its end, by its exact title (statamic-helpers.js).

const { When, Then } = require('@cucumber/cucumber');
const h = require('./statamic-helpers');

/** The field of the publish form whose label is this text ("Intro", "Sections"): its whole group. */
function fieldGroup(page, label) {
  return page.locator('.form-group').filter({ has: page.locator('label', { hasText: h.exact(label) }) }).first();
}

/** The rows of a listing (entries, terms, assets) as a person reads them. */
async function rows(page) {
  return page.locator('table tbody tr').evaluateAll((trs) => trs.map((r) => r.innerText.replace(/\s+/g, ' ').replace(/^Unchecked /, '').trim()).filter(Boolean));
}

/** The row of a listing whose title cell (a link or a button) is this text. */
function row(page, title) {
  return page.locator('table tbody tr').filter({ has: page.locator('a, button, span', { hasText: h.exact(title) }) }).first();
}

/** Wait until a listing has loaded its rows (it loads them as JSON after the page). */
async function listed(page) {
  await page.locator('table tbody tr').first().waitFor({ state: 'visible', timeout: h.WAIT.request }).catch(() => {});
}

/** Open a collection of the Control Panel by its title, as its Collections page links it. */
async function openCollection(world, title) {
  const page = world.page;
  await h.requireControlPanel(world);
  await h.go(page, h.cp(world, 'collections'));
  const link = page.getByRole('link', { name: h.exact(title) }).first();
  if (!(await link.waitFor({ state: 'visible', timeout: h.WAIT.element }).then(() => true).catch(() => false))) {
    const names = await page.locator('main a').evaluateAll((as) => as.map((a) => a.textContent.trim()).filter(Boolean));
    throw h.failure(page, `The control panel has no collection "${title}"; it links: ${[...new Set(names)].slice(0, 12).join(', ')}`, { hint: 'Name the collection as its page titles it ("Blog", "Pages").' });
  }
  await link.click();
  await page.waitForURL(/\/collections\/[^/?#]+(?:[?#].*)?$/, { timeout: h.WAIT.request });
  world.stCollection = { title, handle: new URL(page.url()).pathname.split('/').filter(Boolean).pop() };
  await listed(page);
  return world.stCollection;
}

/** The collection a step works on: the one the scenario opened. */
function collection(world) {
  if (!world.stCollection) throw h.friendly({ message: 'No collection is open.', hint: 'Open one first: "When I open the "Blog" collection".' });
  return world.stCollection;
}

/** A row action of the listing (Publish, Unpublish, Delete), confirmed in the Control Panel's own dialog. */
async function rowAction(world, title, action, confirmName) {
  const page = world.page;
  const target = row(page, title);
  if (!(await target.waitFor({ state: 'visible', timeout: h.WAIT.element }).then(() => true).catch(() => false))) {
    throw h.failure(page, `The listing has no row "${title}" to ${action.toLowerCase()}; it lists: ${(await rows(page)).slice(0, 10).join(' | ')}`, { hint: 'Open the listing it is in first, or check its title.' });
  }
  await target.getByRole('button', { name: 'Open dropdown menu' }).click();
  // The menu loads the actions the row offers as it opens.
  const item = page.getByRole('menuitem', { name: h.exact(action) });
  if (!(await item.waitFor({ state: 'visible', timeout: h.WAIT.element }).then(() => true).catch(() => false))) {
    const offered = await page.getByRole('menuitem').allInnerTexts();
    await page.keyboard.press('Escape');
    throw h.failure(page, `The row "${title}" offers no "${action}"; it offers: ${offered.join(', ')}`, { hint: 'An entry already published offers "Unpublish", a draft "Publish".' });
  }
  await item.click();
  const dialog = page.getByRole('dialog');
  await dialog.waitFor({ state: 'visible', timeout: h.WAIT.element });
  const done = page.waitForResponse((r) => /\/actions$/.test(new URL(r.url()).pathname) && r.request().method() === 'POST', { timeout: h.WAIT.request });
  await dialog.getByRole('button', { name: h.exact(confirmName) }).click();
  const answer = await done;
  if (!answer.ok()) throw h.failure(page, `The control panel refused to ${action.toLowerCase()} "${title}" (${answer.status()}).`, { hint: 'Look at the log of the site.' });
  await dialog.waitFor({ state: 'hidden', timeout: h.WAIT.element }).catch(() => {});
  await h.until(() => h.toasts(page).then((t) => t.length > 0), h.WAIT.element);
  await h.noteToasts(world);
}

/**
 * Open a collection of the Control Panel by its title, from its Collections page; the step waits until its listing has
 * loaded.
 *
 * Example #1: When I open the "Blog" collection
 * Example #2: When I open the "Pages" collection
 * Example #3: And I open the "Blog" collection
 * Example #4: When we open the "Blog" collection
 * Example #5: Given I open the "Pages" collection
 *
 * Fails with: The control panel has no collection "News"; it links: Blog, Pages
 * Hint: Name the collection as its page titles it ("Blog", "Pages").
 */
When(/^(?:I|we) open the "([^"]+)" collection$/, async function (title) {
  await openCollection(this, title);
});

/**
 * The listing of the collection that is open lists an entry of this title, or not; with a status, the entry has it
 * ("Published" or "Draft"), as the Status column says.
 *
 * Example #1: Then the collection should list the entry "Field notes"
 * Example #2: Then the collection should list the entry "Webship test note" as "Draft"
 * Example #3: And the collection should list the entry "Webship test note" as "Published"
 * Example #4: Then the collection should not list the entry "Webship test note"
 * Example #5: * the collection should list the entry "Field notes" as "Published"
 *
 * Fails with: The collection does not list the entry "Field notes" as "Draft": its row reads
 * Hint: Open the collection first ("When I open the "Blog" collection"); a new entry is listed once it is saved.
 */
Then(/^the collection should( not)? list the entry "([^"]+)"(?: as "(Published|Draft|Scheduled|Expired)")?$/, async function (not, title, status) {
  const page = this.page;
  const { handle } = collection(this);
  // The listing as it is now: the page's own listing, loaded again.
  await h.go(page, h.cp(this, `collections/${handle}`));
  await listed(page);
  const target = row(page, title);
  const found = await h.until(async () => (not ? !(await target.count()) : (await target.count()) > 0), h.WAIT.element);
  if (!found) {
    throw h.failure(page, not ? `The collection still lists the entry "${title}".` : `The collection does not list the entry "${title}"; it lists: ${(await rows(page)).slice(0, 10).join(' | ')}`, { hint: 'Open the collection first ("When I open the "Blog" collection"); a new entry is listed once it is saved.' });
  }
  if (!not && status) {
    const said = await h.text(target);
    if (!new RegExp(`\\b${status}\\b`).test(said)) throw h.failure(page, `The collection does not list the entry "${title}" as "${status}": its row reads "${said}".`, { hint: 'The Status column says Published or Draft.' });
  }
});

/**
 * Start a new entry in a collection: its Create Entry, then its title, typed as a person types it; the step waits
 * until the form has made the slug from the title. The entry is deleted at the end of the scenario, whether it was
 * saved or not.
 *
 * Example #1: When I create the entry "Webship test note" in the "Blog" collection
 * Example #2: When I create the entry "Webship draft note" in the "Blog" collection
 * Example #3: And I create the entry "Webship test page" in the "Pages" collection
 * Example #4: When we create the entry "Webship test note" in the "Blog" collection
 * Example #5: Given I create the entry "Webship test note" in the "Blog" collection
 *
 * Fails with: The new entry "Webship test note" got no slug from its title.
 * Hint: The form makes the slug from the title through the site; is it up?
 */
When(/^(?:I|we) create the entry "([^"]+)" in the "([^"]+)" collection$/, async function (title, collectionTitle) {
  const page = this.page;
  const { handle } = await openCollection(this, collectionTitle);
  this.stMade.entries.push({ collection: handle, title });
  const create = page.getByRole('link', { name: 'Create Entry' }).or(page.getByRole('button', { name: 'Create Entry' })).first();
  await create.click();
  // A collection with more than one blueprint asks which one: the first.
  const first = page.getByRole('menuitem').first();
  if (await first.waitFor({ state: 'visible', timeout: 1500 }).then(() => true).catch(() => false)) await first.click();
  const field = page.locator('#field_base_title');
  await field.waitFor({ state: 'visible', timeout: h.WAIT.request });
  await field.fill(title);
  const slug = page.locator('#field_base_slug');
  if (await slug.count()) {
    if (!(await h.until(async () => (await slug.inputValue()) !== '', h.WAIT.element))) throw h.failure(page, `The new entry "${title}" got no slug from its title.`, { hint: 'The form makes the slug from the title through the site; is it up?' });
  }
});

/**
 * Open an entry of the collection that is open, from its listing, to edit it; the step waits until its form shows.
 *
 * Example #1: When I edit the entry "Field notes"
 * Example #2: When I edit the entry "Webship test note"
 * Example #3: And I edit the entry "Field notes"
 * Example #4: When we edit the entry "Field notes"
 * Example #5: * I edit the entry "Webship draft note"
 *
 * Fails with: The collection lists no entry "Spring news" to edit; it lists:
 * Hint: Open its collection first, or check its title.
 */
When(/^(?:I|we) edit the entry "([^"]+)"$/, async function (title) {
  const page = this.page;
  const { handle } = collection(this);
  if (!/\/collections\/[^/]+(?:[?#].*)?$/.test(page.url())) await h.go(page, h.cp(this, `collections/${handle}`));
  await listed(page);
  const link = row(page, title).getByRole('link', { name: h.exact(title) }).first();
  if (!(await link.waitFor({ state: 'visible', timeout: h.WAIT.element }).then(() => true).catch(() => false))) {
    throw h.failure(page, `The collection lists no entry "${title}" to edit; it lists: ${(await rows(page)).slice(0, 10).join(' | ')}`, { hint: 'Open its collection first, or check its title.' });
  }
  await link.click();
  await page.locator('#field_base_title').waitFor({ state: 'visible', timeout: h.WAIT.request });
});

/**
 * Type a text into a rich text field of the entry form, by its label, as a person types it: at the end of what it
 * holds.
 *
 * Example #1: When I fill in the rich text field "Intro" with "A note written by the suite."
 * Example #2: And I fill in the rich text field "Main Content" with "The body of the note."
 * Example #3: When we fill in the rich text field "Intro" with "Short and plain."
 * Example #4: When I fill in the rich text field "Main Content" with "Second paragraph."
 * Example #5: * I fill in the rich text field "Intro" with "Hello."
 *
 * Fails with: The form has no rich text field "Summary".
 * Hint: Name it by its label as the form shows it ("Intro", "Main Content").
 */
When(/^(?:I|we) fill in the rich text field "([^"]+)" with "([^"]*)"$/, async function (label, value) {
  const page = this.page;
  const editor = fieldGroup(page, label).locator('.ProseMirror[contenteditable="true"]').first();
  if (!(await editor.waitFor({ state: 'visible', timeout: h.WAIT.element }).then(() => true).catch(() => false))) {
    throw h.failure(page, `The form has no rich text field "${label}".`, { hint: 'Name it by its label as the form shows it ("Intro", "Main Content").' });
  }
  await editor.click();
  await page.keyboard.press('ControlOrMeta+End');
  await page.keyboard.type(value);
  await h.until(async () => (await h.text(editor)).includes(value.replace(/\s+/g, ' ').trim()), h.WAIT.element);
});

/**
 * A rich text field of the entry form holds this text (as the editor shows it), or not.
 *
 * Example #1: Then the rich text field "Intro" should contain "Notes from a walk along the creek"
 * Example #2: And the rich text field "Main Content" should contain "The body of the note."
 * Example #3: Then the rich text field "Intro" should not contain "Lorem ipsum"
 * Example #4: Then the rich text field "Intro" should contain "written down in blocks"
 * Example #5: * the rich text field "Intro" should contain "A note written by the suite."
 *
 * Fails with: The rich text field "Intro" does not contain "a river"; it reads: "Notes from a walk along the creek, written down in blocks."
 * Hint: Open the entry first ("When I edit the entry "Field notes"").
 */
Then(/^the rich text field "([^"]+)" should( not)? contain "([^"]*)"$/, async function (label, not, value) {
  const page = this.page;
  const editor = fieldGroup(page, label).locator('.ProseMirror').first();
  if (!(await editor.waitFor({ state: 'visible', timeout: h.WAIT.element }).then(() => true).catch(() => false))) {
    throw h.failure(page, `The form has no rich text field "${label}".`, { hint: 'Open the entry first ("When I edit the entry "Field notes"").' });
  }
  const said = await h.text(editor);
  if (said.includes(value) === Boolean(not)) {
    throw h.failure(page, `The rich text field "${label}" ${not ? 'contains' : 'does not contain'} "${value}"; it reads: "${said}".`, { hint: 'Open the entry first ("When I edit the entry "Field notes"").' });
  }
});

/**
 * Turn a switch of the entry form on or off, by its name ("Published"); the step waits until it says so.
 *
 * Example #1: When I switch "Published" off
 * Example #2: When I switch "Published" on
 * Example #3: And I switch "Published" off
 * Example #4: When we switch "Published" on
 * Example #5: * I switch "Published" off
 *
 * Fails with: The form has no switch "Featured".
 * Hint: The entry form has "Published" in its sidebar.
 */
When(/^(?:I|we) switch "([^"]+)" (on|off)$/, async function (name, state) {
  const page = this.page;
  const toggle = page.getByRole('switch', { name: h.exact(name) }).first();
  if (!(await toggle.waitFor({ state: 'visible', timeout: h.WAIT.element }).then(() => true).catch(() => false))) {
    throw h.failure(page, `The form has no switch "${name}".`, { hint: 'The entry form has "Published" in its sidebar.' });
  }
  const want = state === 'on' ? 'true' : 'false';
  if ((await toggle.getAttribute('aria-checked')) !== want) await toggle.click();
  if (!(await h.until(async () => (await toggle.getAttribute('aria-checked')) === want, h.WAIT.element))) {
    throw h.failure(page, `The switch "${name}" did not turn ${state}.`, { hint: 'Look at the form: is the switch disabled?' });
  }
});

/**
 * Save the form with its save button, by the words it shows ("Save & Publish", "Save Draft", "Save & Unpublish",
 * "Save"); the step waits for the site's answer to the save, and fails with the form's own message when it refuses.
 *
 * Example #1: When I save with "Save & Publish"
 * Example #2: When I save with "Save Draft"
 * Example #3: And I save with "Save & Unpublish"
 * Example #4: When we save with "Save"
 * Example #5: * I save with "Save & Publish"
 *
 * Fails with: The form shows no "Save Draft" button; it shows: Save & Publish
 * Hint: The words follow the Published switch: "Save Draft" when it is off on a new entry.
 */
When(/^(?:I|we) save with "([^"]+)"$/, async function (label) {
  const page = this.page;
  const button = page.getByRole('button', { name: h.exact(label) }).first();
  if (!(await button.waitFor({ state: 'visible', timeout: h.WAIT.element }).then(() => true).catch(() => false))) {
    const shown = (await page.getByRole('button').allInnerTexts()).map((t) => t.trim()).filter((t) => /save|publish/i.test(t));
    throw h.failure(page, `The form shows no "${label}" button; it shows: ${shown.join(', ') || 'none'}`, { hint: 'The words follow the Published switch: "Save Draft" when it is off on a new entry.' });
  }
  const answer = page.waitForResponse((r) => ['POST', 'PATCH', 'PUT'].includes(r.request().method()) && !/\/(slug|fieldtypes|preferences)\b/.test(new URL(r.url()).pathname), { timeout: h.WAIT.request });
  await button.click();
  const r = await answer.catch(() => null);
  if (!r) throw h.failure(page, `Pressing "${label}" sent nothing to the site.`, { hint: 'Look at the form: a field may hold an error.' });
  if (!r.ok()) {
    // The site's answer names each field it refused, with its message.
    const body = await r.json().catch(() => null);
    const said = body && body.errors ? Object.values(body.errors).flat().join(' ') : (body && body.message) || '';
    throw h.failure(page, `The site refused the save (${r.status()})${said ? `: ${said}` : '.'}`, { hint: 'Fill in the fields the form marks as required.' });
  }
  await h.until(() => h.toasts(page).then((t) => t.length > 0), h.WAIT.element);
  await h.noteToasts(this);
});

/**
 * A row action of the collection's listing, confirmed in the Control Panel's own dialog: publish a draft, unpublish a
 * published entry, or delete an entry. The step waits for the site's answer.
 *
 * Example #1: When I publish the entry "Webship draft note"
 * Example #2: When I unpublish the entry "Webship test note"
 * Example #3: When I delete the entry "Webship test note"
 * Example #4: And we delete the entry "Webship draft note"
 * Example #5: * I publish the entry "Webship test note"
 *
 * Fails with: The row "Field notes" offers no "Publish"; it offers: Visit URL, Edit, Duplicate, Unpublish, Delete
 * Hint: An entry already published offers "Unpublish", a draft "Publish".
 */
When(/^(?:I|we) (publish|unpublish|delete) the entry "([^"]+)"$/, async function (action, title) {
  const page = this.page;
  const { handle } = collection(this);
  if (!/\/collections\/[^/]+(?:[?#].*)?$/.test(page.url())) await h.go(page, h.cp(this, `collections/${handle}`));
  await listed(page);
  const word = action[0].toUpperCase() + action.slice(1);
  await rowAction(this, title, word, action === 'delete' ? 'Delete' : `${word} Entry`);
});

/**
 * A field of sets (blocks of fields, each of a kind) on the entry form has this many sets.
 *
 * Example #1: Then the field "Sections" should have 2 sets
 * Example #2: And the field "Sections" should have 2 sets
 * Example #3: Then the field "Sections" should have 0 sets
 * Example #4: Then the field "Blocks" should have 3 sets
 * Example #5: * the field "Sections" should have 1 set
 *
 * Fails with: The field "Sections" has 2 sets, not 3.
 * Hint: Open the entry first ("When I edit the entry "Field notes"").
 */
Then(/^the field "([^"]+)" should have (\d+) sets?$/, async function (label, count) {
  const page = this.page;
  const sets = await setsOf(page, label);
  if (sets.length !== Number(count)) throw h.failure(page, `The field "${label}" has ${sets.length} sets, not ${count}.`, { hint: 'Open the entry first ("When I edit the entry "Field notes"").' });
});

/** The sets of a field of sets on the entry form: each its kind (its heading) and its fields' labels and values. */
async function setsOf(page, label) {
  const group = fieldGroup(page, label);
  if (!(await group.waitFor({ state: 'visible', timeout: h.WAIT.element }).then(() => true).catch(() => false))) {
    throw h.failure(page, `The form has no field "${label}".`, { hint: 'Name it by its label as the form shows it ("Sections").' });
  }
  return group.evaluate((g) => {
    const inputs = [...g.querySelectorAll('input[id], textarea[id], select[id]')].filter((i) => /_\d+_[a-z0-9_]+$/i.test(i.id));
    const byIndex = new Map();
    for (const input of inputs) {
      const m = input.id.match(/_(\d+)_([a-z0-9_]+)$/i);
      const label = g.querySelector(`label[for="${input.id}"]`);
      if (!byIndex.has(m[1])) byIndex.set(m[1], { first: input, fields: {} });
      byIndex.get(m[1]).fields[(label ? label.textContent : m[2]).replace(/\*/g, '').trim()] = input.value;
    }
    return [...byIndex.entries()].sort((a, b) => a[0] - b[0]).map(([, set]) => {
      // The set's own block: the widest ancestor of its first field that holds no field of another set.
      let box = set.first;
      while (box.parentElement && box.parentElement !== g && ![...box.parentElement.querySelectorAll('input[id], textarea[id]')].some((i) => /_\d+_/.test(i.id) && i.id.match(/_(\d+)_[a-z0-9_]+$/i)[1] !== set.first.id.match(/_(\d+)_[a-z0-9_]+$/i)[1])) box = box.parentElement;
      const kind = (box.innerText || '').split('\n').map((t) => t.trim()).filter(Boolean)[0] || '';
      return { kind, fields: set.fields };
    });
  });
}

/**
 * A field of sets on the entry form holds a set of this kind (the heading the set shows: "Text block"), and with a
 * field and a value, that set's field holds that value.
 *
 * Example #1: Then the field "Sections" should have the set "Text block"
 * Example #2: Then the field "Sections" should have the set "Text block" with "Heading" reading "What the water said"
 * Example #3: And the field "Sections" should have the set "Call to action" with "Link" reading "/archive"
 * Example #4: Then the field "Sections" should not have the set "Gallery"
 * Example #5: * the field "Sections" should have the set "Call to action" with "Label" reading "Read the archive"
 *
 * Fails with: The field "Sections" has no set "Text block" with "Heading" reading "What the river said"; its sets: Text block (Heading: What the water said; Body: It kept moving, and so did we.)
 * Hint: Name the set by the heading it shows, and its field by its label.
 */
Then(/^the field "([^"]+)" should( not)? have the set "([^"]+)"(?: with "([^"]+)" reading "([^"]*)")?$/, async function (label, not, kind, field, value) {
  const page = this.page;
  const sets = await setsOf(page, label);
  const hit = sets.some((s) => s.kind === kind && (field === undefined || s.fields[field] === value));
  if (hit === Boolean(not)) {
    const what = `the set "${kind}"${field !== undefined ? ` with "${field}" reading "${value}"` : ''}`;
    const listing = sets.map((s) => `${s.kind} (${Object.entries(s.fields).map(([k, v]) => `${k}: ${v}`).join('; ')})`).join(', ') || 'none';
    throw h.failure(page, `The field "${label}" ${not ? 'has' : 'has no'} ${what.replace(/^the /, '')}; its sets: ${listing}`, { hint: 'Name the set by the heading it shows, and its field by its label.' });
  }
});
