Feature: Equipment Maintenance, Inspections, and Condition Logs
  Rental Clerks log inspections, flag check items, schedule workshop blockouts,
  resolve holds, and generate printable summaries, while Site Engineers have read-only access.

  Scenario: Rental Clerk logs an inspection with a schedule blockout, verifies Schedule, resolves hold, and prints summary
    Given I am signed in as Rental Clerk
    When I navigate to "Maintenance" via the sidebar
    Then the Maintenance summary should show "8 / 10" serviceable units and "2" active holds
    When I open the inspection composer for unit "EXC-101"
    And I submit an inspection log titled "Hydraulic relief valve service" with status "Scheduled maintenance", outcome "In maintenance", flagged item "Hydraulic hoses & couplings", and blockout from day 0 to day 3 ahead
    Then I should see the unit maintenance drawer reflect "In maintenance"
    When I close the unit maintenance drawer
    And I navigate to "Schedule" via the sidebar
    Then unit "EXC-101" row should display maintenance blockout "Hydraulic relief valve service"
    When I navigate to "Maintenance" via the sidebar
    And I open the unit drawer for "MID-401"
    And I open the printable maintenance summary
    Then the printable report should display "MID-401" and "Flagged"
    When I close the printable summary
    And I click "Complete & mark serviceable" inside the unit drawer
    Then unit "MID-401" in the drawer should show condition "Serviceable"

  Scenario: Site Engineer views unit condition history in read-only mode
    Given I am signed in as Site Engineer
    When I navigate to "Maintenance" via the sidebar
    Then the "Log inspection" header action should not be visible
    And the 4th maintenance KPI card should show "Logged records" instead of spend
    When I open the unit drawer for "MAX-501"
    Then the drawer should show "Read-only status view" without Clerk edit or cost controls
