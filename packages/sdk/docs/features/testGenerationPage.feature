Feature: TestGeneration page and the commands

  The page is a web interface of the SDK. People paste an updated feature and its tests to check the result quickly, so
  the page must give the same code and the same messages as the commands. The website gives it a function to format code.

Scenario Outline: the same result as the commands
    Given the features and tests of the samples and the demo
    When clicking <button> on the page
    Then the code and the messages are the ones of jbgen <command>
Examples:
    | button                | command    |
    | "Generate test code"  | "testfile" |
    | "Generate Gherkin"    | "doc"      |
    | "Generate comments"   | "comments" |

Scenario Outline: the same result for unusual input
    Given <input>
    When generating the tests on the page and with jbgen testfile
    Then both have the same code and the same messages
Examples:
    | input                                          |
    | "tests with JSX"                               |
    | "tests with JSX and a syntax error"            |
    | "tests with a generic arrow function"          |
    | "tests with a syntax error"                    |
    | "a cell that is not JavaScript"                |
    | "a cell with an unknown identifier"            |
    | "a cell with the name of a browser variable"   |
    | "a feature that is not Gherkin"                |
    | "a feature file without a Feature"             |
    | "no tests yet"                                 |

Scenario: a feature without scenarios
    Given a feature without scenarios
    When generating the tests on the page
    Then a message says that there is nothing to generate

Scenario Outline: tests that cannot become a feature file
    Given tests <problem>
    When generating the Gherkin on the page and with jbgen doc
    Then both have the same code and the same messages
Examples:
    | problem                          |
    | "without a describe block"       |
    | "with several describe blocks"   |
    | "with a syntax error"            |

Scenario: a mistake does not leave the last result
    Given a result on the page
    When pasting a feature with a mistake and generating the tests again
    Then the page has a message instead of the last result
    And the message goes away when the mistake is corrected

Scenario: choosing the same file again
    Given a feature file that was opened on the page
    When it is changed on the disk and chosen again
    Then the page has the new content

Scenario: another example on the same page
    Given a page with a feature and its tests
    When the website shows a page without a feature
    Then the feature of the last page is not used any more
