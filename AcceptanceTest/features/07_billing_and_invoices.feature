Feature: Billing, Invoices, and Itemized Financial Ledger
  Rental Clerks issue and adjust itemized invoices, filter the financial ledger,
  print statements, and export CSVs, while Site Engineers inspect statements and submit payment.

  Scenario: Rental Clerk navigates from Overview to Billing, issues an itemized invoice, prints statement, and exports CSV
    Given I am signed in as Rental Clerk
    When I click "Open billing" from the Overview financial ledger
    Then I should see the Billing summary show "€1,000" collected and "€1,500" outstanding
    When I open the "Ready to invoice" billing tab
    And I create an itemized invoice for order "PO-2" adding "Delivery & haulage" line "Low-loader yard delivery" of 1 x 150 with 10% tax
    Then the invoice drawer should show total "€1,815" and status "Awaiting payment"
    When I open the printable invoice statement
    Then the printable invoice statement should display "INV-0003", "Low-loader yard delivery", and "€1,815"
    When I close the printable summary
    And I close the unit maintenance drawer
    Then the Billing ledger should list "INV-0003" with total "€1,815"
    And exporting the filtered billing CSV ledger should succeed with "INV-0003"

  Scenario: Site Engineer views Billing ledger, verifies read-only permissions on line items, and pays an open invoice
    Given I am signed in as Site Engineer
    When I navigate to "Billing" via the sidebar
    Then the "Issue invoice" header action should not be visible
    When I filter Billing to "Unpaid"
    And I open the statement for invoice "INV-0001"
    Then the invoice drawer should not show "Edit line items"
    When I submit invoice payment with reference "TRF-BILL-2026" inside the drawer
    Then the invoice drawer should show status "Paid"
    And closing the invoice drawer should show "INV-0001" as "Paid" in the ledger
