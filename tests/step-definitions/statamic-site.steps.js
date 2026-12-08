'use strict';

// The front end of the site, as a visitor reads it: an entry's page (there for a published entry, a "not found" page
// for a draft), a menu of the site by its name and the links in it, the entries a listing page links to, and the
// title of a page. A visitor's look is a browser context of its own that was never signed in, so a draft a signed-in
// editor may preview is read as a visitor reads it.

const { Then } = require('@cucumber/cucumber');
const h = require('./statamic-helpers');

/** Open an address of the site as a visitor (a browser context of its own), give fn the page and its answer. */
async function asVisitor(world, where, fn) {
  const context = await world.page.context().browser().newContext({ ignoreHTTPSErrors: true });
  try {
    const page = await context.newPage();
    const answer = await h.go(page, h.siteUrl(world, where));
    return await fn(page, answer);
  } finally {
    await context.close().catch(() => {});
  }
}

/**
 * The site shows a page at this address to a visitor, with this title as its main heading: a published entry, a
 * term, a page. With "not", the address answers "not found" (404): a draft, a deleted entry.
 *
 * Example #1: Then the site should show "Field notes" at "/field-notes"
 * Example #2: Then the site should not show "Webship draft note" at "/webship-draft-note"
 * Example #3: And the site should show "Webship test topic" at "/topics/webship-test-topic"
 * Example #4: Then the site should show "Everyday curiosities" at "/topics/everyday"
 * Example #5: * the site should not show "Webship test note" at "/webship-test-note"
 *
 * Fails with: A visitor gets 404 at /webship-test-note, not the page "Webship test note".
 * Hint: A draft is not shown to visitors: publish it first.
 */
Then(/^the site should( not)? show "([^"]+)" at "([^"]+)"$/, async function (not, title, where) {
  await asVisitor(this, where, async (page, answer) => {
    const status = answer ? answer.status() : 0;
    if (not) {
      if (status !== 404) throw h.failure(page, `A visitor gets ${status} at ${where}, not "not found" (404).`, { hint: 'A published entry is shown to visitors: unpublish or delete it first.' });
      return;
    }
    const heading = page.getByRole('heading', { level: 1 }).first();
    const said = await h.text(heading);
    if (status !== 200 || said.toLowerCase() !== title.toLowerCase()) {
      throw h.failure(page, status !== 200 ? `A visitor gets ${status} at ${where}, not the page "${title}".` : `The page at ${where} is headed "${said}", not "${title}".`, { hint: 'A draft is not shown to visitors: publish it first.' });
    }
  });
});

/** The links of a menu of the page by its accessible name ("Main navigation"), as text and address. */
async function menuLinks(page, name) {
  const nav = page.getByRole('navigation', { name: h.exact(name) }).first();
  if (!(await nav.count())) return null;
  return nav.locator('a').evaluateAll((as) => as.map((a) => ({ text: a.textContent.replace(/\s+/g, ' ').trim(), href: a.getAttribute('href') || '' })));
}

/**
 * A menu of the page, by its accessible name, links this text to this address (a path of the site or a whole
 * address); with "not", it has no link of that text.
 *
 * Example #1: Then the "Main navigation" menu should link "Topics" to "/topics"
 * Example #2: And the "Footer navigation" menu should link "About the Creek" to "/about"
 * Example #3: Then the "Main navigation" menu should link "Webship test link" to "/archive"
 * Example #4: Then the "Main navigation" menu should not link "Webship test link"
 * Example #5: * the "Main navigation" menu should link "Home" to "/"
 *
 * Fails with: The "Main navigation" menu has no link "Shop"; it links: Home → /, Topics → /topics
 * Hint: Name the menu as the page names it (its aria-label) and the link by its text.
 */
Then(/^the "([^"]+)" menu should( not)? link "([^"]+)"(?: to "([^"]+)")?$/, async function (name, not, text, href) {
  const page = this.page;
  const links = await h.until(() => menuLinks(page, name), h.WAIT.element);
  if (!links) {
    const names = await page.getByRole('navigation').evaluateAll((ns) => ns.map((n) => n.getAttribute('aria-label')).filter(Boolean));
    throw h.failure(page, `The page has no "${name}" menu; it has: ${names.join(', ') || 'no named menu'}`, { hint: 'Open a page of the site first; name the menu by its aria-label.' });
  }
  const same = (a, b) => { const p = (u) => { try { return new URL(u, h.base(this)).href.replace(/\/$/, ''); } catch (e) { return u; } }; return p(a) === p(b); };
  const hit = links.find((l) => l.text === text && (href === undefined || same(l.href, href)));
  if (Boolean(hit) === Boolean(not)) {
    throw h.failure(page, not ? `The "${name}" menu still links "${text}" (to ${hit.href}).` : `The "${name}" menu has no link "${text}"${href ? ` to ${href}` : ''}; it links: ${links.map((l) => `${l.text} → ${l.href}`).join(', ')}`, { hint: 'Name the menu as the page names it (its aria-label) and the link by its text.' });
  }
});

/**
 * The page that is open links to the entry of this title (a link whose text is the title), as the home page and a
 * term's page list their entries; with "not", it has no such link.
 *
 * Example #1: Then the page should link to the entry "Field notes"
 * Example #2: Then the page should not link to the entry "Webship draft note"
 * Example #3: And the page should link to the entry "In praise of the very small notebook"
 * Example #4: Then the page should link to the entry "Webship test note"
 * Example #5: * the page should not link to the entry "Webship test note"
 *
 * Fails with: The page does not link to the entry "Spring news".
 * Hint: A listing shows published entries only; open the page that lists it (the home page, a term's page).
 */
Then(/^the page should( not)? link to the entry "([^"]+)"$/, async function (not, title) {
  const page = this.page;
  const count = await page.getByRole('link', { name: h.exact(title) }).count()
    + await page.getByRole('link').filter({ has: page.getByRole('heading', { name: h.exact(title) }) }).count();
  if ((count > 0) === Boolean(not)) {
    throw h.failure(page, not ? `The page links to the entry "${title}".` : `The page does not link to the entry "${title}".`, { hint: 'A listing shows published entries only; open the page that lists it (the home page, a term\'s page).' });
  }
});

/**
 * The title of the page that is open (its document title, the browser's tab) is this text: on this site, the page's
 * own title and the site name a global gives.
 *
 * Example #1: Then the page title should be "Home — Starter's Creek"
 * Example #2: Then the page title should be "Home — Webship creek"
 * Example #3: And the page title should be "Field notes — Starter's Creek"
 * Example #4: Then the page title should be "Page not found — Starter's Creek"
 * Example #5: * the page title should be "Everyday curiosities — Starter's Creek"
 *
 * Fails with: The page title is "Home — Starter's Creek", not "Home — Webship river".
 * Hint: The title is the page's title and the site name of the Settings globals.
 */
Then(/^the page title should be "([^"]*)"$/, async function (title) {
  const page = this.page;
  const got = await h.until(async () => { const t = await page.title(); return t === title ? t : null; }, h.WAIT.element) || await page.title();
  if (got !== title) throw h.failure(page, `The page title is "${got}", not "${title}".`, { hint: 'The title is the page\'s title and the site name of the Settings globals.' });
});
