Feature: Fleet Dispatch, Returns, and Maintenance Safety Guard
  Rental Clerks manage physical unit movements between yard and customer site
  while maintenance holds block unsafe units from dispatch.

  Scenario: Clerk dispatches an In-store unit and marks it Returned while In-maintenance units stay blocked
    Given I am signed in as Rental Clerk
    When I navigate to "Fleet" via the sidebar
    Then unit "MAX-501" should show condition "In maintenance" and have Dispatch disabled
    When I click "Dispatch" for unit "EXC-101"
    Then unit "EXC-101" should show location "Dispatched"
    When I click "Mark returned" for unit "EXC-101"
    Then unit "EXC-101" should show location "Returned"
