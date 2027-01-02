Feature: UI/testOracle

  People choose the inputs of a table, run a function for all of them at once, check the results on the page, and copy
  the table into a feature file. The link of the page is described in oracleLink.feature.

Scenario Outline: results of a table
    Given a page with the numbers 1.5 and -1.5, and the methods ceil and floor
    When clicking run
    Then the cell in row <row> and column <column> changes from -- to <result>
Examples:
    | row | column | result |
    | 1   | 1      | "2"    |
    | 1   | 2      | "1"    |
    | 2   | 1      | "-1"   |
    | 2   | 2      | "-2"   |

Scenario Outline: results with HTML
    Given a function that returns <kind>
    When clicking run
    Then the HTML of the cell is <html>
Examples:
    | kind                      | html                                           |
    | "an element"              | "<b title=\"n = 1\">one</b>"                   |
    | "a list of elements"      | "<ul><li>one</li><li>other</li></ul>"          |
    | "text that looks like it" | "&lt;b&gt;one&lt;/b&gt;"                       |
    | "nothing"                 | "--"                                           |

Scenario Outline: a function that fails
    Given a function that <problem> for the number 2
    When clicking run
    Then the cell of the number 2 is <html>
    And the cell of the number 1 still has its result
Examples:
    | problem                | html                                       |
    | "rejects its promise"  | "<s title=\"Error: too large\">Error</s>"  |
    | "throws an error"      | "too large"                                |

Scenario: the fields of a row
    Given a page with a number, a list of methods, a date and a note
    When clicking the number of the first row
    Then the page has an <input> for the number, a <select> for the method and a <textarea> for the note
    And the date has an <input> of the type "datetime-local"
    And the <input> of the number has the focus
    When clicking the note of the first row, and then the number again
    Then first the <textarea> of the note has the focus, and then the <input> of the number

Scenario Outline: adding and deleting rows
    Given a page with the numbers 1, 2 and 3, where the row of 2 is open
    When clicking <button>
    Then the rows are <rows>
Examples:
    | button         | rows                          |
    | "InsertBefore" | ["1", "-empty-", "2", "3"]    |
    | "InsertAfter"  | ["1", "2", "-empty-", "3"]    |
    | "Delete"       | ["1", "3"]                    |

Scenario: a choice that fills in other fields
    Given a list of currencies, where each currency has its number of digits
    When choosing "JPY" instead of "USD" in the first row
    Then the row has the currency "JPY" and 0 digits

Scenario: pasting a column of a spreadsheet
    Given a page with the numbers 1 and 2
    When clicking the title of the column, and pasting 10, 20 and 30 on separate lines
    Then the rows are 10, 20 and 30
    And the page shows each pasted value in <b>

Scenario: sorting the rows by a column
    Given a page with the numbers 2, 3 and 1, and a function to sort them
    When clicking the title of the method
    Then the rows are 1, 2 and 3, and the title has ↓
    When clicking it again
    Then the rows are 3, 2 and 1, and the title has ↑

Scenario Outline: copying the table
    Given a page with the numbers 1.5 and -1.5, and the methods ceil and floor
    When choosing <format> and clicking copy
    Then the clipboard has the titles and the results, separated by <separator>
Examples:
    | format    | separator |
    | "Gherkin" | " \| "    |
    | "XLS"     | "\t"      |

Scenario: copying the selected cells
    Given a page with the numbers 1.5 and -1.5, and the methods ceil and floor
    When dragging the mouse over the cells of floor, and clicking copy
    Then the clipboard only has the column of floor

Scenario Outline: copying results that are React elements
    Given a function that returns <kind>
    When choosing "Gherkin" and clicking copy
    Then the clipboard has the text that the cell shows, in quotes: <copied>
Examples:
    | kind                          | copied                 |
    | "an element"                  | '"one"'                |
    | "a component"                 | '"Hello Ann"'          |
    | "elements in a list"          | '"one two"'            |
    | "an element with spaces"      | '"few"'                |
    | "an element with a quote"     | '"say \\\\\\\\"hi\\\\\\\\""' |
    | "an element with a \| sign"   | '"a \\\\\| b"'         |
    | "an element without text"     | '""'                   |

Scenario Outline: copying other results
    Given a function that returns <kind>
    When choosing "Gherkin" and clicking copy
    Then the clipboard has the result as it is: <copied>
Examples:
    | kind             | copied      |
    | "text"           | " a \| b "  |
    | "text in quotes" | '"one"'     |
    | "a number"       | "1.5"       |
    | "false"          | "false"     |
    | "nothing"        | ""          |
    | "a list of text" | "one,two"   |

Scenario: copying React elements to a spreadsheet
    Given a function that returns an element with a | sign
    When choosing "XLS" and clicking copy
    Then the clipboard has the text in quotes, and | has no backslash
