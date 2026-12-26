Feature: divider lines in Examples tables

A line of dashes under the header, as in a Markdown table, only separates the header from the rows. It is not an example.

Scenario Outline: divider line under the header
    Given a feature file with <divider> under the header of its examples
    When calling gen-test
    Then the generated tests have only the examples
    When calling gen-report
    Then the report has one passed scenario for each example
Examples:
    | divider              |
    | "\| --- \| --- \|"   |
    | "\|---\|---\|"       |
    | "---\|---"           |
    | "--- \| ---"         |
    | "\| :--- \| ---: \|" |
    | ":---\|:---:"        |
    | "\|:-:\|--------\|"  |

Scenario: divider lines in several tables
    Given a scenario with two tables of examples, and a rule with another one
    And each table has a divider line, one of them after a comment
    When reading the feature file with the SDK
    Then every table has only its examples
    And the lines of the examples are the ones of the file

Scenario Outline: rows that are not a divider line
    Given a feature file with <row> <place>
    When reading the feature file with the SDK
    Then the row is still an example
Examples:
    | row                        | place                     |
    | "\| \\"---\\" \| \\"---\\" \|" | "under the header"        |
    | "\| -1 \| --- \|"          | "under the header"        |
    | "\| - \| - \|"             | "under the header"        |
    | "\| \| \|"                 | "under the header"        |
    | "\| --- \| --- \|"         | "after the first example" |

Scenario: divider line with another number of columns
    Given a feature file with "---|---|---" under a header with two columns
    When calling gen-test
    Then a short message has the position of the line
    And the command should exit with an error code

Scenario: lines of dashes outside of Examples
    Given a feature file with lines of dashes in a data table, a doc string and a description
    When reading the feature file with the SDK
    Then none of them are changed

Scenario: Cucumber of the same process is not changed
    Given a project that also uses the Gherkin parser of Cucumber
    When calling runTests() of the SDK with a divider line in a feature file
    Then the scenarios pass
    And the Gherkin parser of Cucumber still reads a divider line as a row

Scenario: text of dashes in the tests
    Given a test with the text "---" in all the examples
    When calling gen-doc
    Then the cells of the feature file have quotes
    And gen-test and gen-report read them as text
