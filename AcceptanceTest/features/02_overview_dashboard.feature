Feature: Overview Dashboard KPIs, Trends, and Maintenance Alerts
  Both Rental Clerks and Site Engineers monitor rental operations, Recharts trends,
  critical maintenance alerts, and 7-day inspection deadlines directly from Overview.

  Scenario: Rental Clerk views 6 KPI cards with trend graphs and drills down into Maintenance
    Given I am signed in as Rental Clerk
    Then I should see 6 KPI cards on Overview:
      | label                       | value |
      | Active rentals              | 2     |
      | Pending approvals           | 2     |
      | Equipment utilization       | 30%   |
      | Collected revenue           | €1,000 |
      | Critical maintenance alerts | 2     |
      | Inspection deadlines        | 5     |
    And every KPI card should render an interactive Recharts graph
    When I switch the dashboard trend range to "30D"
    Then the KPI trend labels should reflect "(30d)"
    And the Overview maintenance alert section should list "MID-401" and "MAX-501"
    When I click the KPI card "Critical maintenance alerts"
    Then I should navigate to Maintenance filtered to active holds
    And I should see 2 matching maintenance records

  Scenario: Site Engineer views masked KPI cards and inspection deadlines
    Given I am signed in as Site Engineer
    Then I should see 6 KPI cards on Overview:
      | label                       | value  |
      | Active rentals              | 1      |
      | Pending approvals           | 2      |
      | Fleet utilization           | 30%    |
      | Awaiting payment            | €1,500 |
      | Critical maintenance alerts | 2      |
      | Inspection deadlines        | 5      |
    And every KPI card should render an interactive Recharts graph
    And technician names should be hidden on Overview maintenance notices
    When I click the KPI card "Inspection deadlines"
    Then I should navigate to the Maintenance view
