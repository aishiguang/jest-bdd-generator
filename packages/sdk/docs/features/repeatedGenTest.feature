Feature: Calling jbgen testfile again on its own output

Scenario Outline: the second call changes nothing
    Given a feature and tests with <case>
    When calling jbgen testfile, and again with its output as the tests
    Then the output of the first call has <blocks> FOUND blocks
    And the output of the second call is the same as the first
Examples:
    | case                                             | blocks |
    | "a step that another scenario has"               | 1      |
    | "a scenario with only steps of others"           | 2      |
    | "the same step twice"                            | 2      |
    | "a step continued with And"                      | 2      |
    | "a comment sign and a tag in the step"           | 1      |
    | "examples"                                       | 1      |
    | "a step that is in the code as an assertion"     | 0      |

Scenario: own changes in the output stay
    Given the output of jbgen testfile, with own notes around and inside of a FOUND block, and own code under it
    When calling jbgen testfile again
    Then all of them stay, and no FOUND block is added

Scenario: test without step comments
    Given a test that only has own notes and code, and a feature with its scenario
    When calling jbgen testfile twice
    Then the notes and the code stay in the test, once

Scenario: step that is written later
    Given the output of jbgen testfile, where the FOUND block is replaced by the step and its code
    When calling jbgen testfile again
    Then no FOUND block is added
