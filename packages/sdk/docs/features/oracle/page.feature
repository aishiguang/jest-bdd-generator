Feature: web page and shared link of a test oracle

  People choose the inputs, try many of them at once, and send the link of the page to others, who check the same
  table. The link is the review, so it must open the table that was sent, or say clearly that it cannot.

  1. The link has the whole table after the # sign, so nothing is stored on a server.
  2. It has the inputs and also the results that its author saw, so a reviewer notices when the oracle has changed.
  3. Links that were made with older versions still open. They have no results.

Scenario: a reviewer opens the link
    Given a table on the page with edited rows and columns, whose results the author has run
    When a reviewer opens its link in another browser
    Then the page has the same rows and columns in the same order
    And it has the results that the author saw, without clicking run

Scenario: the link is always up to date
    Given a page with a table
    When <change>
    Then the link of the page already has this change, before anything else is clicked
Examples:
    | change                               |
    | "typing another value in a row"      |
    | "choosing another value in a column" |
    | "adding or deleting a row"           |
    | "pasting many values"                |

Scenario: the oracle changed after the link was sent
    Given a link with the results that its author saw
    When the oracle gives another result for one row, and a reviewer opens the link and clicks run
    Then this result shows the value of the link and the value of the oracle
    And a short message has the number of results that differ

Scenario: values in the link
    Given an input <value>
    When opening the link of the page
    Then the input is still <value>
Examples:
    | value                     |
    | NaN                       |
    | -0                        |
    | Infinity                  |
    | "0.10"                    |
    | '数学, a \| b and "quotes"' |
    | false                     |
    | new Date(0)               |

Scenario: another link in the same tab
    Given a page that is already open with one table
    When pasting the link of another table into the address bar
    Then the page has the table of the new link

Scenario: links that cannot be read completely
    Given a link <problem>
    When opening it
    Then the page is not empty, and <message>
Examples:
    | problem                                      | message                                                            |
    | "whose end was cut off by a chat"            | "says that the link is not complete and this is the default table" |
    | "with a # part that is not a table"          | "has the default table"                                            |
    | "with an option that the page no longer has" | "names the value that is missing, and its row or column"           |

Scenario: a link that an app has encoded
    Given a link where a chat replaced + / and = by %2B %2F and %3D
    When opening it
    Then the page has the same table

Scenario: a link that is long
    Given a table with so many rows that its link has more than 8000 characters
    When looking at the page
    Then a short message says that some apps cut a link of this length
    And the link still opens the same table when it is complete

Scenario: links of older versions
    Given a link that was made with version 1.0
    When opening it
    Then the page has the same rows and columns
    And its results are empty until clicking run

Scenario: React strict mode
    Given a page that renders TestOracle inside of StrictMode
    When opening a link
    Then the page has the table of the link and not the default one

Scenario: the web page uses the same oracle
    Given the TestOracle component with the function rounding of math.oracle.ts as its oracle
    When choosing the inputs on the page and clicking run
    Then each result is the one that the oracle command expects for the same inputs

Scenario: check a table of a feature file on the page
    Given the TestOracle component with an oracle
    When pasting an Examples table with its results and clicking run
    Then the page has the same rows, and people can still edit them
    And each result that differs shows the value of the table and the value of the oracle

Scenario: one input fails in a batch
    Given the TestOracle component with an oracle that throws an error for one of 100 rows
    When clicking run
    Then this row shows the message of the error
    And the other 99 rows show their results

Scenario: copy a table that is ready for the feature file
    Given the TestOracle component with the oracle rounding
    When a reviewer opens a link with 4 results and copies the table
    Then it has @oracle:rounding above Examples, a column for each input and result, and a row for each result
    And its text has quotes
    When pasting it below a scenario and calling oracle
    Then no result differs

Scenario: pages made for older versions
    Given the TestOracle component with execute and without an oracle
    When editing the rows, and clicking run and copy
    Then the page and the copied table are the same as in 1.1
    And the link has the inputs without results
