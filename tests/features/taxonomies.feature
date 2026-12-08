@taxonomies
Feature: Taxonomies
  As an editor of the site
  I want to add a topic and remove it again
  So that entries can be grouped the way readers look for them

  Background:
    Given I am a logged in user with the "administrator" user

  Scenario: The topics of the site
    When I open the "Topics" taxonomy
    Then the taxonomy should list the term "Design & making"
    And the taxonomy should list the term "Everyday curiosities"
    And the site should show "Everyday curiosities" at "/topics/everyday"

  Scenario: A term made and deleted
    When I create the term "Webship test topic" in the "Topics" taxonomy
    Then the taxonomy should list the term "Webship test topic"
    And the site should show "Webship test topic" at "/topics/webship-test-topic"
    When I delete the term "Webship test topic"
    Then the taxonomy should not list the term "Webship test topic"
    And the site should not show "Webship test topic" at "/topics/webship-test-topic"
