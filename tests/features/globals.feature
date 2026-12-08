@globals
Feature: Globals
  As an editor of the site
  I want to change a setting every page uses, and put it back
  So that the whole site follows one change

  Background:
    Given I am a logged in user with the "administrator" user
    And I open the "Settings" globals

  Scenario: Changing the site name, and putting it back
    Then the global "Site Name" should read "Starter's Creek"
    When I set the global "Site Name" to "Webship creek"
    Then the global "Site Name" should read "Webship creek"
    When I go to the homepage
    Then the page title should be "Home — Webship creek"
    When I open the "Settings" globals
    And I set the global "Site Name" to "Starter's Creek"
    Then the global "Site Name" should read "Starter's Creek"
