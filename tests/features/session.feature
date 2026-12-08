@session
Feature: Signing in to the control panel
  As the person who runs the site
  I want to sign in to its control panel and out again
  So that its content is mine to change and nobody else's

  Scenario: The super user signs in through the sign-in form
    When I log in with the "administrator" user
    Then I should be logged in with the "administrator" user

  Scenario: A wrong password is refused
    Given I am not logged in
    Then the control panel should refuse "administrator" with a wrong password

  Scenario: Signing out
    Given I am a logged in user with the "administrator" user
    When I sign out of the control panel
    Then I should be signed out of the control panel
