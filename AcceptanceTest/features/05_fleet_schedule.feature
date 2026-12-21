Feature: Interactive Fleet Booking Schedule and Calendar
  Users inspect machine utilization on the 14D/28D timeline, view maintenance blockouts,
  open order details from bars, and start bookings directly from open day slots.

  Scenario: Clerk inspects booking bars, toggles window size, filters Maintenance, and opens order details
    Given I am signed in as Rental Clerk
    When I navigate to "Schedule" via the sidebar
    Then the schedule should display 4 window KPI cards and the daily load row
    And unit "MAX-501" row should display maintenance blockout "Service"
    When I toggle the schedule window to "14D"
    Then the schedule timeline should render 14 date columns
    When I filter schedule status by "Maintenance"
    Then the schedule should display unit "MAX-501" and hide non-maintenance unit "EXC-101"
    When I filter schedule status by "All"
    And I click booking bar "PO-3" on unit "EXC-201"
    Then I should see the PO details modal for "PO-3"

  Scenario: Site Engineer clicks an open schedule day slot to prefill a new order
    Given I am signed in as Site Engineer
    When I navigate to "Schedule" via the sidebar
    When I click an available day cell on unit "DMP-601" 10 days ahead
    Then I should navigate to "New purchase order" with equipment availability loaded for "D-Truck"
