@assets
Feature: Assets
  As an editor of the site
  I want to upload a picture and delete it again
  So that entries can show the files I give them

  Background:
    Given I am a logged in user with the "administrator" user
    And I open the "Assets" asset container

  Scenario: The files of the container
    Then the assets should list "donut.jpg"
    And the assets should not list "webship-test-image.png"

  Scenario: Uploading a file and deleting it
    When I upload the asset "webship-test-image.png"
    Then the assets should list "webship-test-image.png"
    When I go to "/assets/webship-test-image.png"
    Then the response status code should be 200
    When I open the "Assets" asset container
    And I delete the asset "webship-test-image.png"
    Then the assets should not list "webship-test-image.png"
