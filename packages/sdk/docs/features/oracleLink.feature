Feature: shared link of the TestOracle page

  People choose the inputs, try many of them at once, and send the link of the page to others, who check the same
  table. The link is the review, so it must open the table that was sent, or say clearly that it cannot. The link has
  the whole table after the # sign, so nothing is stored on a server.

Scenario Outline: the link is always up to date
    Given a page with a table
    When <change>
    Then the link of the page already has this change, before anything else is clicked
    And the browser has no new entry in its history
Examples:
    | change                                    |
    | "typing another value in a row"           |
    | "choosing another value in a column"      |
    | "typing one value for all the rows"       |
    | "adding a row"                            |
    | "pasting many values"                     |

Scenario Outline: links that cannot be read
    Given a link <problem>
    When opening it
    Then the page has the default table
    And a message says that the link is not complete: <hasMessage>
Examples:
    | problem                                    | hasMessage |
    | "whose end was cut off"                    | true       |
    | "that has only its first characters"       | true       |
    | "with a changed character"                 | true       |
    | "with a # part that is not a table"        | false      |

Scenario: a link that is not complete stays in the address bar
    Given a page that was opened with a link whose end was cut off
    When nothing is changed
    Then the address bar still has this link, and not the one of the default table
    When typing another value in a row
    Then the address bar has the link of the table on the page

Scenario Outline: a link that an app has encoded
    Given a link where an app has <change>
    When opening it
    Then the page has the table that was sent, without a message
Examples:
    | change                                   |
    | "replaced + / and = by %2B %2F and %3D"  |
    | "encoded it twice"                       |
    | "replaced + by a space"                  |
    | "added a full stop at the end"           |

Scenario: another link in the same tab
    Given a page that is already open with one table and its results
    When pasting the link of another table into the address bar
    Then the page has the table of the new link, without the old results
    When going back in the browser
    Then the page has the first table

Scenario: a link that cannot be read in the same tab
    Given a page that is already open with one table
    When pasting a link whose end was cut off into the address bar
    Then the page still has its table
    And a message says that the link is not complete
    When clicking a link to a part of the page, such as #details
    Then the page still has its table

Scenario Outline: values in the link
    Given a table with the value <value>
    When opening the link of the page
    Then the value is still <value>
Examples:
    | value                        |
    | NaN                          |
    | Infinity                     |
    | -Infinity                    |
    | -0                           |
    | "0.10"                       |
    | "NaN"                        |
    | "数学, a \| b and 'quotes'"  |
    | false                        |
    | new Date(0)                  |

Scenario Outline: numbers and dates to choose from
    Given a page that offers <value> in a list
    When opening a link with this value
    Then the value is chosen, without a message
Examples:
    | value        |
    | NaN          |
    | Infinity     |
    | new Date(0)  |

Scenario: pasting NaN
    Given a page with a column of numbers
    When pasting the values 1, NaN and text into it
    Then the table has 1, NaN and an empty value

Scenario: a value that the page no longer offers
    Given a link with a value that is not in the list of the page any more, in a row and in a column
    When opening it
    Then the table still has both values
    And a message names each value, and its row or column
    And the link of the page still has them

Scenario: links of older versions
    Given a link that was made with version 0.3.1
    When opening it
    Then the page has the same rows and columns
    And the link of the page is the same

Scenario: React strict mode
    Given a page that renders TestOracle inside of StrictMode
    When opening a link
    Then the page has the table of the link and not the default one

Scenario: the page around the table renders again
    Given a page with an edited row, whose default rows are a new array each time
    When the page renders again, and a link to a part of the page is clicked
    Then the table still has the edited row, and people can go on editing it

Scenario: default rows that arrive later
    Given a page whose default rows are empty while they are downloaded
    When the default rows arrive
    Then the page has them

Scenario: typing a negative number
    Given a page with a column of numbers
    When typing -1.5 one character after the other
    Then the value is -1.5

Scenario: a website that is rendered on a server
    Given a server and a browser that load the parts of the page in another order
    When both render the page
    Then the elements have the same class names, so the page that a link opens has its styles
