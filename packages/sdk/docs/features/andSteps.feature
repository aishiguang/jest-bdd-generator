Feature: Step comments with And and But

`//@And`, `//@But` and `//@*` continue the step before them, as in Gherkin.

Scenario Outline: gen-report finds the steps of the comments
    Given a scenario with a <keyword> step, and the same keyword in the comment of the test
    When calling gen-report
    Then the scenario is reported as passed
Examples:
    | keyword |
    | "And"   |
    | "But"   |
    | "*"     |

Scenario: a step after And fails
    Given a test that fails in the code below an And comment
    When calling gen-report
    Then only the And step is reported as failed
    And the command should exit with an error code

Scenario: And is the first comment of a test
    Given a test that starts with an And comment
    When calling gen-doc
    Then the step is written as Given

Scenario: gen-doc writes the steps
    Given a test with And and But comments below Given and Then
    When calling gen-doc and then gen-report with its output
    Then the feature file has the steps with And and But
    And the scenario is reported as passed

Scenario: gen-test reuses the steps
    Given a test with an And comment and a feature with the same steps
    When calling gen-test
    Then the code below the And comment is kept once
    And no step is generated as TODO

Scenario: gen-comments marks code that matches an And step
    Given a test with an And comment and a test with the same code without comments
    When calling gen-comments
    Then the code gets the comment of the step
