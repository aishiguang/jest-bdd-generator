Feature: Step comments of version 0.3 with a backslash

Version 0.3 needed a backslash before a slash or a brace in a step comment. It is optional now: `\/` is the same as `/`.

Scenario: gen-report finds the step with and without the backslash
    Given the step <comment> in the tests and <feature> in the feature file
    When calling gen-report
    Then the scenario is reported as passed
Examples:
    | comment        | feature        |
    | "N \\\\/ 3"      | "N / 3"        |
    | "N / 3"        | "N / 3"        |
    | "N \\\\/ 3"      | "N \\\\/ 3"      |
    | "N / 3"        | "N \\\\/ 3"      |
    | "a \\\\{key\\\\}"  | "a {key}"      |
    | "C:\\\\temp"     | "C:\\\\temp"     |

Scenario: both forms of a step with examples
    Given two scenarios with the same step, one with "<total> \/ 3" and one with "<total> / 3"
    When calling gen-report
    Then no step is ambiguous
    And each example has its own result

Scenario: gen-doc writes the step without the backslash
    Given a test with the step "N \/ 3"
    When calling gen-doc
    Then the feature file has the step "N / 3"

Scenario: gen-test reuses the step
    Given a test with the step "N \/ 3" and a feature file with "N / 3"
    When calling gen-test
    Then the code of the step is reused
    And no step is generated as TODO

Scenario: gen-comments writes the step without the backslash
    Given a test with the step "N \/ 3" and a test with the same code without comments
    When calling gen-comments
    Then the code gets the comment "N / 3"
