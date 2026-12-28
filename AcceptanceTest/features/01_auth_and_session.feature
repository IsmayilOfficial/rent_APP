Feature: Authentication and Persistent Sessions
  Rental Clerks and Site Engineers sign in securely, see role-appropriate navigation,
  and stay signed in across browser reloads using persisted session tokens.

  Scenario: Invalid credentials show an authentication error
    Given I open the RentIt login page
    When I sign in with username "clerk1" and password "wrong-password"
    Then I should see the alert error "Invalid username or password."

  Scenario: Rental Clerk signs in, persists session across refresh, and signs out
    Given I open the RentIt login page
    When I sign in with username "clerk1" and password "clerk1"
    Then I should be on the dashboard greeting "Welcome back, Hannah"
    And the sidebar account summary should show "Hannah Lind" and "Rental Clerk"
    And the sidebar navigation should include "Overview, New Order, Orders, Billing, Customers, Schedule, Fleet, Maintenance"
    When I reload the browser page
    Then I should still see the dashboard greeting "Welcome back, Hannah"
    When I click Sign out
    Then I should be redirected to the login page

  Scenario: Site Engineer sees customer-scoped navigation
    Given I am signed in as Site Engineer
    Then I should be on the dashboard greeting "Welcome back, Marcus"
    And the sidebar account summary should show "Marcus Berg" and "Site Engineer"
    And the sidebar navigation should include "Overview, New Order, My Orders, Billing, Customers, Schedule, Fleet, Maintenance"

  Scenario: Header quick-switch role toggle switches live permissions and scoped views
    Given I am signed in as Rental Clerk
    Then I should be on the dashboard greeting "Welcome back, Hannah"
    When I switch role preview to "Site Engineer" from the header
    Then I should be on the dashboard greeting "Welcome back, Marcus"
    And the sidebar account summary should show "Marcus Berg" and "Site Engineer"
    And the sidebar navigation should include "Overview, New Order, My Orders, Billing, Customers, Schedule, Fleet, Maintenance"
    When I reload the browser page
    Then I should still see the dashboard greeting "Welcome back, Marcus"
    When I switch role preview to "Rental Clerk" from the header
    Then I should be on the dashboard greeting "Welcome back, Hannah"
    And the sidebar account summary should show "Hannah Lind" and "Rental Clerk"
