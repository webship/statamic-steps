@must-fail
Feature: Assertions that must fail
  Each scenario asserts what the test site is not: its last step must fail with the message its description
  announces, and a hint. tests/check-must-fail.js runs them (npm run test:must-fail). They only read the site.

  Scenario: A collection the site does not have
    Fails with: The control panel has no collection "News"
    Given I am a logged in user with the "administrator" user
    When I open the "News" collection

  Scenario: An entry the collection does not have
    Fails with: The collection does not list the entry "Spring news"
    Given I am a logged in user with the "administrator" user
    When I open the "Blog" collection
    Then the collection should list the entry "Spring news"

  Scenario: A published entry is not a draft
    Fails with: The collection does not list the entry "Field notes" as "Draft"
    Given I am a logged in user with the "administrator" user
    When I open the "Blog" collection
    Then the collection should list the entry "Field notes" as "Draft"

  Scenario: Rich text the entry does not hold
    Fails with: The rich text field "Intro" does not contain "a river"
    Given I am a logged in user with the "administrator" user
    When I open the "Blog" collection
    And I edit the entry "Field notes"
    Then the rich text field "Intro" should contain "a river"

  Scenario: The wrong number of sets
    Fails with: The field "Sections" has 2 sets, not 3.
    Given I am a logged in user with the "administrator" user
    When I open the "Blog" collection
    And I edit the entry "Field notes"
    Then the field "Sections" should have 3 sets

  Scenario: A set's field with another value
    Fails with: The field "Sections" has no set "Text block" with "Heading" reading "What the river said"
    Given I am a logged in user with the "administrator" user
    When I open the "Blog" collection
    And I edit the entry "Field notes"
    Then the field "Sections" should have the set "Text block" with "Heading" reading "What the river said"

  Scenario: The navigation in another order
    Fails with: The navigation lists Home, Topics, The Archive, About the Creek; not About the Creek, Home.
    Given I am a logged in user with the "administrator" user
    When I open the "Main" navigation
    Then the navigation should list "About the Creek", "Home"

  Scenario: A term the taxonomy does not have
    Fails with: The taxonomy does not list the term "Gardening"
    Given I am a logged in user with the "administrator" user
    When I open the "Topics" taxonomy
    Then the taxonomy should list the term "Gardening"

  Scenario: A file the container does not have
    Fails with: The assets do not list "missing.png"
    Given I am a logged in user with the "administrator" user
    When I open the "Assets" asset container
    Then the assets should list "missing.png"

  Scenario: A global with another value
    Fails with: The global "Site Name" reads "Starter's Creek", not "Webship river".
    Given I am a logged in user with the "administrator" user
    When I open the "Settings" globals
    Then the global "Site Name" should read "Webship river"

  Scenario: A page the site does not have
    Fails with: A visitor gets 404 at /spring-news, not the page "Spring news".
    Then the site should show "Spring news" at "/spring-news"

  Scenario: A published entry is on the site
    Fails with: A visitor gets 200 at /field-notes, not "not found" (404).
    Then the site should not show "Field notes" at "/field-notes"

  Scenario: A link the menu does not have
    Fails with: The "Main navigation" menu has no link "Shop"
    When I go to the homepage
    Then the "Main navigation" menu should link "Shop" to "/shop"

  Scenario: Another page title
    Fails with: The page title is "Home — Starter's Creek", not "Home — Webship river".
    When I go to the homepage
    Then the page title should be "Home — Webship river"

  Scenario: An entry the home page does not list
    Fails with: The page does not link to the entry "Spring news".
    When I go to the homepage
    Then the page should link to the entry "Spring news"

  Scenario: A message the control panel did not show
    Fails with: The control panel did not say "Entry published"; it said: nothing
    Given I am a logged in user with the "administrator" user
    When I open the "Blog" collection
    Then the control panel should say "Entry published"
