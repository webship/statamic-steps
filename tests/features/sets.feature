@sets
Feature: A field of sets
  As an editor of the site
  I want an entry built of blocks of different kinds, each with its own fields
  So that a page can hold a text block and a call to action in the order I choose

  Background:
    Given I am a logged in user with the "administrator" user
    And I open the "Blog" collection

  Scenario: The sample entry's blocks
    When I edit the entry "Field notes"
    Then the rich text field "Intro" should contain "Notes from a walk along the creek"
    And the field "Sections" should have 2 sets
    And the field "Sections" should have the set "Text block" with "Heading" reading "What the water said"
    And the field "Sections" should have the set "Text block" with "Body" reading "It kept moving, and so did we."
    And the field "Sections" should have the set "Call to action" with "Label" reading "Read the archive"
    And the field "Sections" should have the set "Call to action" with "Link" reading "/archive"
    And the field "Sections" should not have the set "Gallery"
