<p align="center"><img src="https://raw.githubusercontent.com/webship/statamic-steps/2.0.x/assets/logo.svg" alt="Statamic logo" width="160"></p>

# statamic-steps

[![Test](https://github.com/webship/statamic-steps/actions/workflows/test.yml/badge.svg)](https://github.com/webship/statamic-steps/actions/workflows/test.yml)

<!-- links:start -->
**Links:** [npm](https://www.npmjs.com/package/@webship-js/statamic-steps) · [GitHub](https://github.com/webship/statamic-steps) · [Issues](https://github.com/webship/statamic-steps/issues) · [Changelog](https://github.com/webship/statamic-steps/blob/2.0.x/CHANGELOG.md) · [Docs](https://webship.co/docs/webship-js/2.0.x/statamic-step-definitions) · [Webship-js](https://webship.co/docs/webship-js/2.0.x)
<!-- links:end -->

Cucumber step definitions for testing Statamic, the flat-file CMS built on Laravel, with
[webship-js](https://webship.co/docs/webship-js/2.0.x), a BDD browser automation harness built on Playwright and
Cucumber-js. The pack targets the free **Solo** edition and covers what a person does in its Control Panel and on the
site it makes:

- **signing in and out**: an account of the users registry by its handle, the sign-in form, a wrong password refused,
  who the Control Panel is signed in as, signing out, and the messages it shows ("Entry published", "Item deleted");
- **entries**: a collection's listing, a new entry with its title and rich text, the Published switch, the save as a
  draft or published, an entry opened to edit, the row actions of the listing (publish, unpublish, delete, each
  confirmed as the Control Panel asks), and what the rich text holds;
- **a field of sets**: how many sets it holds, and a set of a kind with the value of one of its fields;
- **navigation**: its items in order, a link added and removed;
- **taxonomies**: its terms, a term made and deleted;
- **assets**: the files of a container, a file uploaded and deleted;
- **globals**: a field of a global set changed and saved, and what it reads;
- **the front end**: a page a visitor gets at an address (or a "not found" for a draft), a menu by its name and its
  links, the entries a page links to, and the page title.

Every step waits on the Control Panel's own signals: it names its signed-in user in its own configuration, saves a form
with one request whose answer the step waits for, and fills the slug of a new entry from its title through the site
(the step waits for that value). No step waits on the clock.

What a scenario adds (entries, terms, assets, navigation links) is removed at its end, each by its exact name, even
when the scenario fails; a global it changes is put back. The removal runs in a browser session of its own, as the
manager account.

No step phrase names the platform or its field types: a scenario reads `When I fill in the rich text field "Intro" with
"..."` and `Then the field "Sections" should have the set "Text block" with "Heading" reading "What the water said"`.

CI builds a real site with [DDEV](https://ddev.com) on the runner (the skeleton 6.5.5 with the CMS 6.44.2 on Laravel
13.45.0, the free starter kit "Starter's Creek" 2.0.0 (MIT) with its sample content, the super user of the suite, a
field of sets added to the blog blueprint and a sample entry that fills it), runs the whole suite against it twice on
every push and pull request, checks after each run that the site holds what it held before, then runs the assertions
that must fail; see [The test site](#the-test-site) and [`.github/workflows/test.yml`](.github/workflows/test.yml).

## Signing in first

Most scenarios start by signing in, so these are the steps to know first:

| Step | What it does |
| --- | --- |
| `Given I am a logged in user with the "administrator" user` | Signs in to the Control Panel as an account of the users registry, by its handle. The first time in a run through the form, then its session is put back |
| `When I log in with the "administrator" user` | Fills and sends the sign-in form with the account's e-mail address and password, and asserts nothing: for scenarios about the sign-in itself |
| `When I log in as "administrator@example.com" with the password "wrong"` | The sign-in form, with an e-mail address and a password as typed |
| `Given I am not logged in` | The browser forgets its session: a visitor |
| `Then I should be logged in with the "administrator" user` | The Control Panel is signed in as that account |
| `When I sign out of the control panel` | "Sign out" of the user menu; waits until the sign-in form shows |
| `Then I should be signed out of the control panel` | The Control Panel sends the browser to its sign-in form |
| `Then the control panel should refuse "administrator" with a wrong password` | A wrong password (made by the step) is refused, and nobody is signed in |
| `Then the control panel should say "Entry published"` | A message the Control Panel showed since the scenario began |

```gherkin
Scenario: Signing out
  Given I am a logged in user with the "administrator" user
  When I sign out of the control panel
  Then I should be signed out of the control panel
```

## From nothing to a green run

What the machine needs: Docker, [DDEV](https://ddev.com), git, python3, and Node.js 24 or later with npm. The site,
its PHP and its Node.js run in DDEV's containers.

**1. The site.** Either way makes the same site: the free Solo edition (no licence key, Pro off), the starter kit's
sample content, the field "Sections" in the blog blueprint and the sample entry "Field notes" (see
[The test site](#the-test-site)).

The pack's own build script (the one CI runs) makes it in a DDEV project. Its account is the super user
`administrator@example.com`, password `dD.123123ddd`:

```bash
git clone https://github.com/webship/statamic-steps.git
SITE_DIR="$PWD/statamic-site" statamic-steps/.github/scripts/build-ddev-site.sh
```

The site answers at `https://statamicsteps.ddev.site`, its Control Panel at `/cp`.

In the [Webship Workspace](https://github.com/webship/workspace) (container-based, DDEV by default), its Statamic
plugin builds the same site in a sites folder and wires this pack into the testing setup of the site. It needs the
Laravel plugin, which `--with-needs` adds. With `--add-users` its account is the same super user,
`administrator@example.com` with the password `dD.123123ddd` (without it, the site's one account is the workspace's
own):

```bash
bash core/scripts/plugins.sh --require @webship.co/workspace-statamic --with-needs
bash core/scripts/plugins.sh --activate statamic --with-needs
bash core/scripts/plugins.sh --install statamic --with-needs
bash dev/cmd-statamic-project.sh cmssite --install --add-users --sample-data
bash dev/cmd-tools-testing.sh cmssite --run
```

That site answers at `https://cmssite.ddev.site`.

**2. A test project.**

```bash
mkdir cms-tests && cd cms-tests
npm init -y
npm install --save-dev webship-js @webship-js/statamic-steps
npx init-webship-js
```

**3. `cucumber.js`.** Add the pack's step definitions after webship-js's own, and give the world its parameters:

```javascript
requireModule: ['tsx/cjs'],
require: [
  'node_modules/webship-js/tests/step-definitions/**/*.js',
  'node_modules/@webship-js/statamic-steps/tests/step-definitions/**/*.js',
],
tags: process.env.CUCUMBER_TAGS || 'not @wip and not @must-fail',
worldParameters: {
  launchUrl: process.env.LAUNCH_URL || 'https://statamicsteps.ddev.site',
  // The address of the Control Panel, and the account that removes what a scenario made and puts back a global.
  cpPath: '/cp',
  manager: 'administrator',
  // The folder of the files a scenario uploads (the pack's own are found too).
  fixturesPath: 'tests/fixtures',
  users: {
    // The test site's account (step 1); CMS_ADMINISTRATOR_EMAIL and CMS_ADMINISTRATOR_PASSWORD give another.
    administrator: {
      email: process.env.CMS_ADMINISTRATOR_EMAIL || 'administrator@example.com',
      password: process.env.CMS_ADMINISTRATOR_PASSWORD || 'dD.123123ddd',
    },
  },
  // The browser's own complaints, not the site's: the sign-in page asks for a passkey the headless browser cannot
  // give, and the Control Panel reloads itself once after a sign-in (a 409 answer).
  javascript: { mode: 'warn', levels: ['error'], ignore: 'Resident credentials|status of 409' },
  // … webship-js's own parameters (minWaitTime, screenshot …)
},
```

This repository's own [`cucumber.js`](cucumber.js) is a whole example.

**4. A feature.** Copy one of the pack's features (they ship in
`node_modules/@webship-js/statamic-steps/tests/features/`) into `tests/features/`, or write one:

```gherkin
Feature: The sample entry
  Scenario: Its blocks
    Given I am a logged in user with the "administrator" user
    When I open the "Blog" collection
    And I edit the entry "Field notes"
    Then the field "Sections" should have the set "Text block" with "Heading" reading "What the water said"
```

**5. Run.** Set `LAUNCH_URL` to the site's address (the default is the build script's), and run:

```bash
LAUNCH_URL=https://statamicsteps.ddev.site npx cucumber-js
LAUNCH_URL=https://cmssite.ddev.site npx cucumber-js           # the Workspace's site
npx cucumber-js tests/features/entries.feature                 # one feature
CUCUMBER_TAGS=@assets npx cucumber-js                          # one tag
```

## Install

```bash
npm install --save-dev webship-js @webship-js/statamic-steps
```

Then add its steps to `cucumber.js`, after those of webship-js, as in [From nothing to a green run](#from-nothing-to-a-green-run).

In the [Webship Workspace](https://webship.co/docs/webship-workspace/1.0.x) (container-based, DDEV by default), the [`@webship.co/workspace-statamic`](https://webship.co/docs/webship-workspace/1.0.x/plugins/statamic) plugin builds a site and wires this pack into its tests: see [its Install section](https://github.com/webship/workspace-statamic#install).

## Steps

Each step's JSDoc in [`tests/step-definitions/`](tests/step-definitions) gives five ways to write it and what it says
when it fails.

### Entries and their fields

| Step | What it does |
| --- | --- |
| `When I open the "Blog" collection` | A collection from the Collections page; waits for its listing |
| `Then the collection should list the entry "Field notes"` / `should not list` | An entry of the listing, by its title |
| `Then the collection should list the entry "Webship test note" as "Draft"` | … with its status (`Published`, `Draft`) |
| `When I create the entry "Webship test note" in the "Blog" collection` | Create Entry and its title; waits for the slug the form makes. Deleted at the end of the scenario |
| `When I edit the entry "Field notes"` | Opens an entry of the listing |
| `When I fill in the rich text field "Intro" with "..."` | Types into a rich text field, by its label |
| `Then the rich text field "Intro" should contain "..."` / `should not contain` | What a rich text field holds |
| `When I switch "Published" off` / `on` | A switch of the form, by its name |
| `When I save with "Save Draft"` | The save button by its words (`Save & Publish`, `Save Draft`, `Save & Unpublish`, `Save`); waits for the site's answer |
| `When I publish the entry "Webship test note"` / `unpublish` / `delete` | A row action of the listing, confirmed in the Control Panel's dialog |
| `Then the field "Sections" should have 2 sets` | How many sets a field of sets holds |
| `Then the field "Sections" should have the set "Text block" with "Heading" reading "..."` | A set of a kind (the heading it shows), and the value of one of its fields; `should not have the set "..."` too |

### Navigation, taxonomies, assets and globals

| Step | What it does |
| --- | --- |
| `When I open the "Main" navigation` | A navigation; waits for its tree |
| `Then the navigation should list "Home", "Topics", "The Archive", "About the Creek"` | Every item of its top level, in order |
| `When I add the link "Webship test link" to "/archive" to the navigation` | Add Nav Item, Apply, Save Changes. Removed at the end of the scenario |
| `When I remove "Webship test link" from the navigation` | Its Remove, confirmed, and Save Changes |
| `When I open the "Topics" taxonomy` | A taxonomy; waits for its terms |
| `Then the taxonomy should list the term "Design & making"` / `should not list` | A term of the taxonomy |
| `When I create the term "Webship test topic" in the "Topics" taxonomy` | Create Term, its title and slug, saved. Deleted at the end of the scenario |
| `When I delete the term "Webship test topic"` | Its Delete, confirmed |
| `When I open the "Assets" asset container` | An asset container; waits for its files |
| `Then the assets should list "donut.jpg"` / `should not list` | A file of the container |
| `When I upload the asset "webship-test-image.png"` | Uploads a file of the fixtures folder; waits for the site's answer. Deleted at the end of the scenario |
| `When I delete the asset "webship-test-image.png"` | Its Delete, confirmed |
| `When I open the "Settings" globals` | A global set; waits for its form |
| `When I set the global "Site Name" to "Webship creek"` | Changes a text field and saves; put back at the end of the scenario |
| `Then the global "Site Name" should read "Starter's Creek"` | What a field of the global set holds |

### The front end

| Step | What it does |
| --- | --- |
| `Then the site should show "Field notes" at "/field-notes"` | A visitor (a browser that was never signed in) gets the page, headed with that title |
| `Then the site should not show "Webship draft note" at "/webship-draft-note"` | A visitor gets "not found" (404): a draft, a deleted entry |
| `Then the "Main navigation" menu should link "Topics" to "/topics"` / `should not link "..."` | A menu of the page by its accessible name, and a link in it |
| `Then the page should link to the entry "Field notes"` / `should not link` | The page lists that entry |
| `Then the page title should be "Home — Starter's Creek"` | The title of the page |

## Rules of a suite

- **Accounts are configuration.** The build makes them; a scenario never creates or deletes one. The free Solo
  edition has one account, a super user, and no roles: roles, permissions, revisions and more accounts are Pro
  features, so the pack does not cover them.
- **What a scenario adds, it removes**: entries, terms, assets and navigation links by their exact names, at its end,
  even when it fails; a changed global is put back. Name your own with "Webship test …" or another prefix no real item
  has.
- **Sign in sparingly**: the Control Panel lets an address send its sign-in form four times a minute. The pack signs in
  once per account and run and puts the session back after that; a step that must send the form past the limit waits
  the seconds the Control Panel says (up to a minute) and sends it again.
- **A visitor has a browser of its own**: the front-end steps open a page in a browser context that was never signed
  in, so a draft a signed-in editor could preview is read as a visitor reads it.

## What the CMS does that a suite meets

- The sign-in page asks the browser for a passkey as it loads; a headless browser cannot give one and logs
  "Resident credentials or empty 'allowCredentials' lists are not supported". After a sign-in the Control Panel answers
  its first request with 409 and reloads itself. Neither is the site's fault; the README's `cucumber.js` ignores them.
- Its messages ("Entry published", "Item deleted", "Saved") leave after about two seconds: every page of the scenario
  notes them as they come, and `the control panel should say` reads those notes.
- A new entry's and a new term's slug is made from the title by a request to the site: the step waits for the slug
  before it saves, or the form refuses the save.
- A row's menu loads the actions it offers as it opens: the steps wait for the item by its name.
- A form with changes asks before the browser leaves it: a step that leaves it means to, and the pack accepts.
- An uploaded file is listed once the site has answered the upload.
- The CMS checks with its vendor's service for news and licences from the server; with no network it logs a timeout
  and carries on.

## Users and roles

The accounts this suite signs in as, each with a real role of Statamic (the build makes them with its own tools).

| User | Role in Statamic | What they can do |
| --- | --- | --- |
| `administrator` | super user (free Core edition, one admin account) | Everything |

Roles as Statamic documents them: https://statamic.dev/licensing

## Test users

| Handle | E-mail address | Account | Used for |
| --- | --- | --- | --- |
| `administrator` | `administrator@example.com` | the super user (the only account of the Solo edition) | everything, and the removal of what a scenario made |

## The test site

[`.github/scripts/build-ddev-site.sh`](.github/scripts/build-ddev-site.sh) makes it in a DDEV project (`laravel`,
nginx, PHP 8.4, no database container):

1. the skeleton `statamic/statamic` 6.5.5 with `statamic/cms` 6.44.2 on `laravel/framework` 13.45.0, pinned;
2. the free Solo edition: `STATAMIC_LICENSE_KEY` empty and `STATAMIC_PRO_ENABLED=false`; SQLite, file sessions and
   cache;
3. the starter kit `statamic/starter-kit-starters-creek` 2.0.0 (MIT), with its sample content (the blog, the pages,
   the topics, the main navigation, the assets, the Settings globals) and its front end, built with its own npm
   scripts;
4. the super user `administrator@example.com`, made by a PHP script that reads the password from stdin
   ([`site/statamic-site.php`](site/statamic-site.php)), so it never shows on a command line;
5. the field "Sections" in the blog blueprint: a field of sets with the sets "Text block" (Heading, Body) and
   "Call to action" (Label, Link), and the entry "Field notes" that holds one set of each;
6. the app set to production (`APP_ENV=production`, `APP_DEBUG=false`).

`COUNTS_ONLY=1` prints what the site holds (the entries of each collection and their states, the terms, the assets,
the navigation, the globals, the users); CI compares it before and after each run.

## The assertions that must fail

[`tests/must-fail/assertions.feature`](tests/must-fail/assertions.feature) asserts what the site is not (an entry, a
set, a term, a file or a link it does not have, a value a global does not hold …). `npm run test:must-fail` runs them
and checks that each one fails at its last step with the message it announces and a hint, so a step that would pass
anywhere is caught.

## Logo

The logo is the Statamic icon of [Simple Icons](https://simpleicons.org) 16.37.0 (CC0-1.0), filled with the brand
colour the set lists (`#FF269E`).

## Sponsor

Webship-js, its step packs, Webship Workspace and its plugins are free and open source. If they help your team, please [sponsor Webship](https://webship.co/sponsor). Sponsorship keeps them working with every new release of the platforms they test.

## License

MIT, see [LICENSE](LICENSE). The pack only tests the CMS: it holds none of its code.
