Feature: Billing, Invoices, and Itemized Financial Ledger
  Rental Clerks issue, adjust, and void itemized invoices, browse line-by-line
  financial ledgers, filter by status and category, print statements/ledgers, and
  export CSV/JSON reports, while Site Engineers inspect statements and submit payment.

  Scenario: Rental Clerk issues an itemized invoice, uses ledger filters and exports, prints ledger, and voids the invoice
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
    When I switch Billing view to "Itemized ledger"
    And I filter Billing category to "Delivery & haulage"
    Then the itemized ledger should list "Low-loader yard delivery" and show "1 line entry"
    And exporting the itemized CSV ledger should succeed with "Low-loader yard delivery"
    And exporting the billing JSON ledger should succeed with "Low-loader yard delivery"
    When I open the printable financial ledger report
    Then the printable ledger report should display "Low-loader yard delivery" and "Itemized billing ledger"
    When I close the printable summary
    And I clear Billing filters
    And I switch Billing view to "Invoices"
    And I open the statement for invoice "INV-0003"
    And I void the invoice with reason "Revised haulage charge"
    Then the invoice drawer should show status "Void"
    And closing the invoice drawer should show "INV-0003" in the "Void" billing tab
    And the "Ready to invoice" billing tab should list order "PO-2" again

  Scenario: Site Engineer views Billing ledger, cannot edit or void invoices, and pays an open invoice
    Given I am signed in as Site Engineer
    When I navigate to "Billing" via the sidebar
    Then the "Issue invoice" header action should not be visible
    When I filter Billing to "Unpaid"
    And I open the statement for invoice "INV-0001"
    Then the invoice drawer should not show "Edit line items"
    And the invoice drawer should not show "Void invoice"
    And a direct API request to void invoice "INV-0001" should return status 403
    When I submit invoice payment with reference "TRF-BILL-2026" inside the drawer
    Then the invoice drawer should show status "Paid"
    And closing the invoice drawer should show "INV-0001" as "Paid" in the ledger
