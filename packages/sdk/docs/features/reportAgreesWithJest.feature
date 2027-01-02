Feature: Reports agree with Jest

Scenario: all the samples as one big project
    Given the features and tests of the SDK, the demo and the samples in one project
    When calling jbgen report, and running the same tests with Jest
    Then every example has the result of Jest in the report
    And only the known exceptions are different

Scenario: the big project after jbgen testfile
    Given the features and tests of the SDK, the demo and the samples in one project
    When calling jbgen testfile for all of them, and replacing the tests by its output
    Then no test is lost
    And calling it again changes nothing
    And every example still has the result of Jest in the report

Scenario Outline: each example has its own result
    Given tests with <style>, where only the last example fails
    When calling jbgen report
    Then the first example is reported as passed and the last one as failed
Examples:
    | style                                       |
    | "a column that no step has"                 |
    | "examples in a variable"                    |
    | "examples with as const"                    |
    | "examples in arrays"                        |
    | "examples without names"                    |
    | "a template table of examples"              |
    | "numbers with an exponent"                  |
    | "a title with $a"                           |
    | "a title with $a, and <a> in the feature"   |
    | "a title with %s"                           |
    | "a title with <a> in both"                  |

Scenario Outline: examples that cannot be told apart
    Given tests with <style>, where one of the examples fails
    When calling jbgen report
    Then the scenario is reported as failed
Examples:
    | style                                     |
    | "a failing column that the feature lacks" |
    | "a feature without examples"              |
    | "rows that are added later"               |

Scenario Outline: an example that the tests do not have
    Given tests with <style>, and an example in the feature that they do not have
    When calling jbgen report
    Then the example is not reported as passed
Examples:
    | style                          |
    | "examples in a variable"       |
    | "examples in arrays"           |
    | "a template table of examples" |
    | "a title with $a"              |

Scenario Outline: step in a block of code
    Given a test that has its last step in <block>
    When calling jbgen report and jbgen testfile
    Then the scenario is reported as passed
    And the generated tests are the same and still pass
Examples:
    | block                        |
    | "a for loop"                 |
    | "a while loop"               |
    | "an else block"              |
    | "an else if block"           |
    | "a try block"                |
    | "a finally block"            |
    | "a try block with all steps" |

Scenario: steps with a table or a text block
    Given a feature with the same step with a table, with a text block and with nothing under it
    When calling jbgen report
    Then all the scenarios are reported as passed

Scenario Outline: feature files from other styles of examples
    Given tests with <style>
    When calling jbgen doc, and then jbgen report with its feature file
    Then the feature file has the examples
    And each example has its own result
Examples:
    | style                          |
    | "examples in a variable"       |
    | "examples in arrays"           |
    | "a template table of examples" |
    | "a title with $a"              |
