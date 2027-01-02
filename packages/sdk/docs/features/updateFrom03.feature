Feature: updating from 0.3

  Websites and scripts that work with 0.3.1 must keep working after the update, without other packages or settings.

Scenario Outline: the web UI needs no other packages than before
    Given a website that has only the packages that <entry> of 0.3.1 imports
    When following the imports of <entry>
    Then all of its packages are <packages>
Examples:
    | entry               | packages                                                                                                   |
    | "UI/TestGeneration" | "@cucumber/gherkin, @cucumber/messages, @monaco-editor/react, react, styled-components, typescript"        |
    | "UI/TestStory"      | "@cucumber/gherkin, @cucumber/messages, @monaco-editor/react, react, styled-components, typescript"        |
    | "UI/TestOracle"     | "pako, react, styled-components"                                                                           |

Scenario: the web UI of websites that spread only arrays
    Given a website that spreads only arrays, with the pages TestStory and TestOracle
    When clicking a step of the story, and running the oracle
    Then the story shows the code of the step
    And the oracle shows its results

Scenario: TestGeneration formats the tests only if the website can
    Given TestGeneration on a website with and without a function to format code
    When generating the test code on both
    Then only the function of the website formats it
    And both have the same code

Scenario Outline: the examples of the exported classes keep their values
    Given tests that have <code> in their examples
    When reading the examples with JestToGherkin
    Then the value is <value>, as in 0.3.1
    And the generated feature file has the cell <cell>
Examples:
    | code      | value     | cell      |
    | "true"    | "true"    | "true"    |
    | "false"   | "false"   | "false"   |
    | "null"    | "null"    | "null"    |
    | "'true'"  | "true"    | "\"true\"" |
    | "visitor" | "visitor" | "visitor" |
    | "-1.5"    | -1.5      | "-1.5"    |

Scenario: code that uses the types of 0.3.1
    Given TypeScript code that reads the examples as text and numbers, and extends the exported classes
    When compiling it with the types of the package
    Then there are no errors
