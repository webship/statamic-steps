@navigation
Feature: Navigation
  As an editor of the site
  I want to add a link to the site's menu and take it out again
  So that visitors find what matters from every page

  Background:
    Given I am a logged in user with the "administrator" user
    And I open the "Main" navigation

  Scenario: The main navigation and the menu it makes
    Then the navigation should list "Home", "Topics", "The Archive", "About the Creek"
    When I go to the homepage
    Then the "Main navigation" menu should link "Topics" to "/topics"
    And the "Footer navigation" menu should link "About the Creek" to "/about"

  Scenario: Adding a link and removing it again
    When I add the link "Webship test link" to "/archive" to the navigation
    Then the navigation should list "Home", "Topics", "The Archive", "About the Creek", "Webship test link"
    When I go to the homepage
    Then the "Main navigation" menu should link "Webship test link" to "/archive"
    When I open the "Main" navigation
    And I remove "Webship test link" from the navigation
    Then the navigation should list "Home", "Topics", "The Archive", "About the Creek"
    When I go to the homepage
    Then the "Main navigation" menu should not link "Webship test link"
