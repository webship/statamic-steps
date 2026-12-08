@entries
Feature: Entries, drafts and publishing
  As an editor of the site
  I want to write entries with rich text, keep one as a draft and publish it when it is ready
  So that visitors read only what is finished

  Background:
    Given I am a logged in user with the "administrator" user

  Scenario: A draft is listed as a draft and is not on the site
    When I create the entry "Webship draft note" in the "Blog" collection
    And I fill in the rich text field "Intro" with "A draft written by the suite."
    And I switch "Published" off
    And I save with "Save Draft"
    Then the collection should list the entry "Webship draft note" as "Draft"
    And the site should not show "Webship draft note" at "/webship-draft-note"

  Scenario: Publishing a draft puts it on the site, deleting it takes it off
    When I create the entry "Webship test note" in the "Blog" collection
    And I fill in the rich text field "Intro" with "A note written by the suite."
    And I fill in the rich text field "Main Content" with "The body of the note."
    And I switch "Published" off
    And I save with "Save Draft"
    And I publish the entry "Webship test note"
    Then the control panel should say "Entry published"
    And the collection should list the entry "Webship test note" as "Published"
    And the site should show "Webship test note" at "/webship-test-note"
    When I edit the entry "Webship test note"
    Then the rich text field "Intro" should contain "A note written by the suite."
    And the rich text field "Main Content" should contain "The body of the note."
    When I open the "Blog" collection
    And I delete the entry "Webship test note"
    Then the control panel should say "Item deleted"
    And the collection should not list the entry "Webship test note"
    And the site should not show "Webship test note" at "/webship-test-note"

  Scenario: Unpublishing an entry from the form
    When I create the entry "Webship test note" in the "Blog" collection
    And I save with "Save & Publish"
    Then the collection should list the entry "Webship test note" as "Published"
    When I edit the entry "Webship test note"
    And I switch "Published" off
    And I save with "Save & Unpublish"
    Then the collection should list the entry "Webship test note" as "Draft"
    And the site should not show "Webship test note" at "/webship-test-note"
