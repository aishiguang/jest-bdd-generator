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

Scenario Outline: last step comment without code
    Given a test that ends with a step comment <place>
    When calling jbgen report, jbgen doc and jbgen test
    Then the scenario is reported as passed
    And the feature file has the step
    And the generated tests keep the comment and have no TODO
Examples:
    | place                    |
    | "at the end of the test" |
    | "in an empty test"       |

Scenario: if block before the next step
    Given a test with an if block that ends with throw before the next step
    When calling jbgen test
    Then the generated tests have the throw only once
    And they still pass

Scenario: steps in an if block
    Given a test with a step comment in an if block
    When calling jbgen test
    Then the generated tests have the code of the step only once
    And they still pass
