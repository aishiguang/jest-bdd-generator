Feature: Tests of larger projects

Scenario: package with ES modules
    Given a package.json with "type": "module", and tests with import
    When calling jbgen report
    Then the scenario is reported as passed

Scenario Outline: example with the same text as another step
    Given an example <cell> for "a card is <state> to <person>", and another scenario with the step "a card is addressed to <person>"
    When calling jbgen report
    Then no step is ambiguous
    And each example of both scenarios has its own result
Examples:
    | cell            |
    | "\"addressed\"" |
    | "addressed"     |

Scenario: text without quotes that is the same as another step
    Given the cell addressed without quotes in the feature file, and with quotes in the tests
    When calling jbgen report
    Then a message says that the cell needs quotes
    And only its scenario is reported as failed

Scenario: last step comment without code
    Given a test with code that ends with a step comment, and a plain comment under it
    When calling jbgen report, jbgen doc and jbgen testfile
    Then the scenario is reported as passed
    And the feature file has the step
    And the generated tests keep both comments and have no TODO

Scenario: test with step comments and no code at all
    Given a test that has only step comments and a plain comment
    When calling jbgen report and jbgen testfile
    Then the scenario is reported as pending, without an error code
    And the generated tests keep the comments, and have a TODO for each step
    And the scenario is still reported as pending with the generated tests

Scenario: step that only another scenario has, without code
    Given a new scenario with a step that has no code in the test of another scenario
    When calling jbgen testfile
    Then the new test has a TODO for the step

Scenario: if block before the next step
    Given a test with an if block that ends with throw before the next step
    When calling jbgen testfile
    Then the generated tests have the throw only once
    And they still pass

Scenario: steps in an if block
    Given a test with a step comment in an if block
    When calling jbgen testfile
    Then the generated tests have the code of the step only once
    And they still pass
