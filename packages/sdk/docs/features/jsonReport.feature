Feature: jbgen report --json

`jbgen report --json` prints one JSON object instead of the progress of Cucumber, so that scripts and AI harnesses can read the result without parsing text. The HTML report is still written, and the exit code is the same as without `--json`. Warnings go to the standard error, as before.

Scenario: all the scenarios pass
    Given a feature whose scenarios all pass
    When calling jbgen report --json
    Then the standard output is only one JSON object
    And it has "success" true, the counts of scenarios and steps, the HTML report and no failures
    And the command exits with 0

Scenario: a step fails an assertion
    Given a scenario whose Then step fails an expect() in Jest
    When calling jbgen report --json
    Then the failure has the feature file, the line and the name of the scenario
    And the text and the line of the failing step, and the message of Jest
    And the expected and received values of Jest
    And the tests file and the line of the code of the step
    And the command exits with 1

Scenario: an example of a Scenario Outline fails
    Given a Scenario Outline whose second example fails
    When calling jbgen report --json
    Then the failure has the line of the scenario and the line of the example

Scenario Outline: a scenario fails without an assertion
    Given a scenario with <problem>
    When calling jbgen report --json
    Then the failure has the status <status> and the step
    And the command exits with 1
Examples:
    | problem                                  | status      |
    | "a step that no tests file has"          | "undefined" |
    | "no test in the tests file"              | "failed"    |

Scenario: pending steps are counted, but are not failures
    Given a scenario with a step that still returns 'pending'
    When calling jbgen report --json
    Then the count of pending scenarios is 1
    And there are no failures, and "success" is true

Scenario: an option that is not valid
    Given pathFeatureInput is a folder that does not exist
    When calling jbgen report --json
    Then the standard output is a JSON object with "success" false and the error
    And the command exits with 1

Scenario: the old command name
    When calling gen-report --json
    Then the standard output is the same JSON object
    And the warning about the old name is only in the standard error

Scenario: the SDK returns the same object
    When calling runTestsWithSummary() of the SDK
    Then it returns the object that jbgen report --json prints
    And runTests() still returns whether the scenarios passed

Scenario: --help shows --json
    When calling jbgen report --help
    Then the help has --json and what it prints

Scenario: a feature file in a subfolder
    Given the feature file docs/features/math/round.feature, whose scenario fails
    When calling jbgen report --json with that feature file
    Then the failure has the path docs/features/math/round.feature
    And the report is docs/reports/math/round-report.html

Scenario: a step of the Background fails
    Given a feature whose Background has a step that fails in Jest
    When calling jbgen report --json
    Then the failing step has the line of the Background

Scenario: a test fails outside of its steps
    Given a test whose beforeEach() throws an error
    When calling jbgen report --json
    Then the failure has the status "failed" and the error of the hook in its message
