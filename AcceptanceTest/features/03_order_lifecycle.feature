Feature: Purchase Order, Extension, and Invoice Lifecycle
  Site Engineers submit equipment hire requests, request extensions, and pay invoices,
  while Rental Clerks approve or decline orders and issue invoices.

  Scenario: Site Engineer checks availability and submits a new Purchase Order
    Given I am signed in as Site Engineer
    When I navigate to "New Order" via the sidebar
    And I search for equipment "mini" from day 10 to day 14 ahead
    And I select the equipment model "Mini excavator"
    And I submit the order for customer "BLD-AT-901" at site "42 North Wharf"
    Then I should see an order submitted toast notification
    And the Orders list should contain an order for "BLD-AT-901" with status "Pending approval"

  Scenario: Rental Clerk accepts a pending order and declines another pending order
    Given I am signed in as Site Engineer
    When I navigate to "New Order" via the sidebar
    And I search for equipment "d-truck" from day 15 to day 18 ahead
    And I select the equipment model "D-Truck"
    And I submit the order for customer "BLD-REJ-02" at site "West Gate"
    Then I sign out
    When I sign in with username "clerk1" and password "clerk1"
    And I navigate to "Orders" via the sidebar
    When I click "Accept" on order "PO-1"
    Then order "PO-1" should show status "Open"
    When I click "Reject" on order "BLD-REJ-02"
    Then order "BLD-REJ-02" should show status "Closed"

  Scenario: Site Engineer requests an extension and Clerk approves and declines extensions
    Given I am signed in as Site Engineer
    When I navigate to "My Orders" via the sidebar
    When I request a 2-day extension on order "PO-2" for reason "Concrete curing delay"
    Then order "PO-2" should show status "Extension pending"
    When I sign out
    And I sign in with username "clerk1" and password "clerk1"
    And I navigate to "Orders" via the sidebar
    When I click "Approve ext." on order "PO-2"
    Then order "PO-2" should show status "Open"
    When I click "Decline" on order "PO-3"
    Then order "PO-3" should show status "Extension declined"

  Scenario: Rental Clerk invoices a returned order and Site Engineer settles payment
    Given I am signed in as Rental Clerk
    When I navigate to "Orders" via the sidebar
    And I click "Invoice" on order "PO-2"
    Then order "PO-2" should show status "Invoiced"
    When I sign out
    And I sign in with username "site-engineer" and password "password"
    And I navigate to "My Orders" via the sidebar
    When I pay the invoice for order "PO-2" with reference "TRF-AT-2026"
    Then order "PO-2" should show status "Closed"
