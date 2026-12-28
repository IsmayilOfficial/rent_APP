Feature: Customers, Job Sites, and Account Directory
  Rental Clerks manage contractor accounts, credit limits, and registered job sites
  with printable dossiers and exports, while Site Engineers view their scoped account read-only.

  Scenario: Rental Clerk creates a customer account, adds a job site, prints dossier, and exports directory
    Given I am signed in as Rental Clerk
    When I navigate to "Customers" via the sidebar
    Then the Customers KPI "Active accounts" should show "2"
    And the Customers directory should list "BuildIt Construction" and "Nordic Civil Works"
    When I create a customer account named "Harborline Civil Ltd" with contact "Klara Rebane" and credit limit 30000
    Then the customer drawer should show "Harborline Civil Ltd" and "CUST-004"
    When I add a job site "East Wharf Pier 2" with code "HLC-PIER-02" inside the customer drawer
    Then the customer drawer should list job site "East Wharf Pier 2" and code "HLC-PIER-02"
    When I open the printable customer dossier
    Then the printable customer dossier should display "Harborline Civil Ltd" and "HLC-PIER-02"
    When I close the printable summary
    And I close the customer drawer
    When I switch Customers view to "Job sites"
    Then the Customers directory should list job site "HLC-PIER-02"
    And exporting the customers CSV directory should succeed with "Harborline Civil Ltd"
    And exporting the job sites CSV directory should succeed with "HLC-PIER-02"
    And exporting the customers JSON directory should succeed with "Harborline Civil Ltd"

  Scenario: Site Engineer views scoped customer account without management controls
    Given I am signed in as Site Engineer
    When I navigate to "Customers" via the sidebar
    Then the "New customer" header button should not be visible
    And the Customers directory should list "BuildIt Construction" and not list "Nordic Civil Works"
    When I open the dossier for customer "BuildIt Construction"
    Then the customer drawer should not show "Edit account"
    And the customer drawer should not show "Add job site"
    And the customer drawer should show active rentals section with "PO-2"
    When I open the printable customer dossier
    Then the printable customer dossier should display "BuildIt Construction" and "Active rentals on hire"
    When I close the printable summary
    And a direct API request to create a customer account should return status 403
