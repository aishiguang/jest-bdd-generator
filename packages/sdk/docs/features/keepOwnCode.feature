Feature: jbgen testfile keeps the code that people wrote

Scenario: step that is renamed in the feature
    Given a test with code in every step, and a feature where the <position> step has another text
    When calling jbgen testfile, and again with its output as the tests
    Then the code of the old step stays in place under its old comment, once
    And the new step has a TODO right after it
    And the output of the second call is the same as the first
Examples:
    | position |
    | "first"  |
    | "middle" |
    | "last"   |

Scenario: step that is removed from the feature
    Given a test with code in every step, and a feature without one of the steps
    When calling jbgen testfile
    Then the test is not changed

Scenario: template of a renamed step
    Given a step that only has the TODO of jbgen testfile, and is renamed in the feature
    When calling jbgen testfile
    Then only the new step has a TODO

Scenario: same step twice with other code
    Given a test and a feature with the same step twice, and other code in each
    When calling jbgen testfile
    Then the test is not changed

Scenario: code that the feature does not have
    Given tests with <code>, and a feature with one more scenario
    When calling jbgen testfile, and again with its output as the tests
    Then all the lines of the tests stay, in the same order
    And the new scenario is added once
    And the output of the second call is the same as the first
Examples:
    | code                                       |
    | "a test that is not in the feature"        |
    | "a scenario that is renamed"               |
    | "hooks, variables and functions"           |
    | "comments between the tests"               |
    | "blocks in the describe block"             |
    | "another describe block"                   |
    | "a timeout and other test functions"       |
    | "a test without braces"                    |
    | "a test with a reference to a function"    |
    | "examples that are the same"               |
    | "examples that the feature does not have"  |
    | "a title with $a"                          |
    | "the same title twice"                     |
    | "a feature with another name"              |

Scenario: place of new scenarios
    Given a feature with new scenarios before, between and after the ones of the tests
    When calling jbgen testfile
    Then the tests have the order of the feature

Scenario: renamed step in a report
    Given a test with a renamed step, after calling jbgen testfile
    When calling jbgen report
    Then the new step is pending, and the scenario is not reported as passed
    When the code is moved to the new step
    Then the scenario is reported as passed
