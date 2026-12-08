@site
Feature: The front end
  As a visitor of the site
  I want its pages, its menus and its entries
  So that I can read it

  Scenario: The home page lists the published entries
    Given I am not logged in
    When I go to the homepage
    Then the page title should be "Home — Starter's Creek"
    And the "Main navigation" menu should link "Home" to "/"
    And the page should link to the entry "Field notes"
    And the page should link to the entry "In praise of the very small notebook"

  Scenario: An entry's page and a topic's page
    Then the site should show "Field notes" at "/field-notes"
    And the site should show "Everyday curiosities" at "/topics/everyday"
    When I go to "/topics/everyday"
    Then the page should link to the entry "Field notes"

  @js-off
  Scenario: A page that is not there
    When I go to "/no-such-page"
    Then the response status code should be 404
    And I should see "Error 404"
