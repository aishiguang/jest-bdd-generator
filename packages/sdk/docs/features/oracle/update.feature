Feature: update of Examples by a test oracle

  Open: it is not decided if the command may write results at all. Without this feature, the command only checks, and
  people change results on the web page or in the feature file. The other features do not depend on this one.

  1. The command writes only when it is told to. With update=empty it fills in the empty results, and with update=all
     it also replaces the ones that differ.
  2. It only writes results. The git diff is the review, so it has nothing but the results that changed.

Scenario: fill in the empty results
    Given a table with @oracle:rounding, where one result is empty and another one differs
    When calling oracle with update=empty
    Then the empty result is filled in
    And the one that differs is reported and not changed
    And the command should exit with an error code

Scenario: replace the results that differ
    Given a table with @oracle:rounding, where 2 of 12 results differ
    When calling oracle with update=all
    Then only these 2 cells have new values
    And a short message has the line, the value before and the value after of each one
    And the command should exit without an error code

Scenario: nothing to write
    Given a table with @oracle:rounding, where every result matches
    When calling oracle with update=all
    Then the feature file is not changed

Scenario: rows and columns stay as they are
    Given a table without a row for one of the inputs of its oracle, and without a column for one of its results
    When calling oracle with update=all
    Then no row and no column is added
    And the inputs are not changed

Scenario: how a new value is written
    Given an empty result, and the oracle returns <returned>
    When calling oracle with update=empty
    Then the cell is <cell>
Examples:
    | returned    | cell                                   |
    | 5.05078125  | '5.05078125'                           |
    | "5.05"      | '"5.05"'                               |
    | "a\|b"      | '"a\\\\\|b"'                           |
    | "a\\nb"     | '"a\\\\\\\\nb"'                        |
    | true        | 'true'                                 |
    | null        | 'null'                                 |
    | undefined   | ''                                     |
    | -0          | '-0'                                   |
    | NaN         | 'NaN'                                  |
    | [1, "a"]    | '[1,"a"]'                              |
    | new Date(0) | 'new Date("1970-01-01T00:00:00.000Z")' |

Scenario: an update keeps the rest of the file
    Given a table with <layout> and one result that differs
    When calling oracle with update=all
    Then git diff has only <diff>
Examples:
    | layout                                           | diff                      |
    | "comments, tags and text around the table"       | "the line of the cell"    |
    | "a divider line under the header"                | "the line of the cell"    |
    | "Windows line endings"                           | "the line of the cell"    |
    | "columns that are not aligned"                   | "the line of the cell"    |
    | "aligned columns, and a new value that fits"     | "the line of the cell"    |
    | "aligned columns, and a new value that is wider" | "the lines of this table" |

Scenario: a table that cannot be updated
    Given two tables with results that differ, where the oracle of the first one throws an error for one row
    When calling oracle with update=all
    Then the first table is not changed, not even its other rows
    And the second table is updated
    And the command should exit with an error code
