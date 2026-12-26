Feature: Examples checked by a test oracle

  A test oracle is a function that knows the right results. Today it only runs in the web UI, and its table is copied
  by hand, so nobody notices when the source of the results changes later. Here a table names its oracle, and one
  command finds the cells that no longer match, or rewrites them. The table stays written out in the feature file, so
  people, AI agents and git always see the values.

  1. A table names its oracle with a tag directly above its Examples, such as @oracle:rounding.
  2. The oracle is an exported function with that name in an oracle file, such as tests/math.oracle.ts. It takes a row
     as an object and returns an object with the results, such as { result: 1235 }. It can be async.
  3. The names that it returns are the result columns. All the other columns are inputs, and only people change them.
  4. Results are compared by value, as toEqual of Jest does, and are written as JavaScript or JSON like every cell.
  5. An oracle must not call the code that the tests check. Otherwise an update would write the mistakes of this code
     into the table, and the tests would pass.

  The function of the SDK is runOracles, and the command is `oracle` of the unified CLI. It only checks, unless it is
  called with update=true.

Scenario: every cell matches
    Given a table with @oracle:rounding, where every result is the one of the oracle
    When calling oracle
    Then a short message has the number of tables and rows that were checked
    And the command should exit without an error code

Scenario: the source of an oracle changes
    Given a table of plural rules that matches its oracle, which reads plurals.json
    When the rule of one language changes in plurals.json
    And calling oracle
    Then a short message has the file, the line, the column, the written value and the expected value of each old cell
    And the feature file is not changed
    And the command should exit with an error code

Scenario: update the old cells
    Given a table with @oracle:rounding, where 2 of 12 results are old
    When calling oracle with update=true
    Then only these 2 cells have new values
    And a short message has the line, the old value and the new value of each one
    And the command should exit without an error code
    When calling oracle again
    Then every cell matches

Scenario: write only the inputs
    Given a table with @oracle:rounding and a new row with an empty result
    When calling oracle
    Then the empty result is reported as an old cell
    When calling oracle with update=true
    Then the result of the new row is filled in

Scenario: columns that the oracle does not return
    Given a table with the columns num, method, note and result
    And an oracle that returns result and also reason, which is not in the table
    When calling oracle with update=true
    Then only cells of result can change
    And no column is added

Scenario: one table with several result columns
    Given a table with the columns num, ceil and floor
    And an oracle that returns ceil and floor
    When calling oracle with update=true
    Then the old cells of both columns have new values

Scenario: the same value in another format is not old
    Given the oracle returns <returned>, and the cell is <cell>
    When calling oracle with update=true
    Then the feature file is not changed
Examples:
    | returned       | cell            |
    | 1235           | "1235.0"        |
    | "ceil"         | "'ceil'"        |
    | { a: 1, b: 2 } | "{ b: 2, a: 1}" |
    | undefined      | ""              |
    | NaN            | "0 / 0"         |

Scenario: how a new value is written
    Given an old cell, and the oracle returns <returned>
    When calling oracle with update=true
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
    Given a feature file with <layout> and one old cell
    When calling oracle with update=true
    Then git diff has only <diff>
Examples:
    | layout                                           | diff                      |
    | "comments, tags and text around the table"       | "the line of the cell"    |
    | "a divider line under the header"                | "the line of the cell"    |
    | "Windows line endings"                           | "the line of the cell"    |
    | "columns that are not aligned"                   | "the line of the cell"    |
    | "aligned columns, and a new value that fits"     | "the line of the cell"    |
    | "aligned columns, and a new value that is wider" | "the lines of this table" |

Scenario: tables without an oracle
    Given a scenario with two Examples tables, where only the second one has @oracle:rounding
    When calling oracle with update=true
    Then the first table is not checked and not changed

Scenario: no table has an oracle
    Given a feature tree without any @oracle tag
    When calling oracle
    Then a short message says that no table has an oracle
    And the command should exit without an error code

Scenario: which oracle file belongs to a feature
    Given the feature file <feature> with @oracle:rounding, and the oracle file <oracle> with rounding
    When calling oracle
    Then the oracle file is used: <used>
Examples:
    | feature              | oracle                  | used  |
    | "math.feature"       | "math.oracle.ts"        | true  |
    | "math.feature"       | "math.oracle.tsx"       | true  |
    | "math.feature"       | "math/round.oracle.ts"  | true  |
    | "math/round.feature" | "math.round.oracle.ts"  | true  |
    | "math/round.feature" | "math.oracle.ts"        | true  |
    | "math.feature"       | "mathematics.oracle.ts" | false |
    | "math.feature"       | "text.oracle.ts"        | false |

Scenario: one oracle for several features
    Given text.oracle.ts, which exports rounding again from math.oracle.ts
    When calling oracle for text.feature with @oracle:rounding
    Then the oracle of math.oracle.ts is used

Scenario: two oracle files with the same name in them
    Given math.oracle.ts and math/round.oracle.ts, which both export a different rounding
    When calling oracle for math.feature with @oracle:rounding
    Then a short message names both files
    And the table is not checked
    And the command should exit with an error code

Scenario: oracle files run like the tests of the project
    Given an oracle file that needs <need>
    When calling oracle
    Then the table is checked
Examples:
    | need                                         |
    | "TypeScript"                                 |
    | "a path alias of the Jest config"            |
    | "a package with type module"                 |
    | "a JSON file next to it"                     |
    | "a constant that it exports, used in a cell" |

Scenario: a table that cannot be checked
    Given a table with @oracle:rounding, where <problem>
    When calling oracle with update=true
    Then a short message has the file, the line and <reason>
    And this table is not changed, not even its other rows
    And the other tables are still updated
    And the command should exit with an error code
Examples:
    | problem                                           | reason                                  |
    | "no oracle file belongs to the feature"           | "the oracle file that it needs"         |
    | "the oracle file does not export rounding"        | "the names that the file exports"       |
    | "the oracle file has a syntax error"              | "the position of the error"             |
    | "the oracle throws an error for one row"          | "the message of the error"              |
    | "the oracle cannot download its source"           | "the message of the error"              |
    | "the oracle returns 1235 and not an object"       | "the result columns that it can have"   |
    | "the oracle returns no name that is in the table" | "the names that it returned"            |
    | "the oracle returns a function as a result"       | "that it cannot be written in a cell"   |
    | "the oracle returns a React element as a result"  | "that it cannot be written in a cell"   |
    | "an input is hello world, without quotes"         | "that text needs quotes"                |
    | "an input is visitor, which nobody defines"       | "that the oracle file has to export it" |

Scenario: a tag that does not name one oracle for one table
    Given a feature file with <tags>
    When calling oracle
    Then a short message has the line and says that <reason>
    And the command should exit with an error code
Examples:
    | tags                                         | reason                              |
    | "@oracle:rounding on the Feature"            | "the tag belongs above an Examples" |
    | "@oracle:rounding on a Scenario"             | "the tag belongs above an Examples" |
    | "@oracle:rounding @oracle:plural on a table" | "a table can have only one oracle"  |
    | "@oracle: on a table"                        | "the name of the oracle is missing" |

Scenario: a part of the tables
    Given the tables of math/round.feature with @smoke, math/floor.feature and text/trim.feature, which are all old
    When calling oracle with update=true and <options>
    Then only the tables of <features> are updated
Examples:
    | options                         | features       |
    | "the folder docs/features/math" | "round, floor" |
    | "the file math/round.feature"   | "round"        |
    | "tags @smoke"                   | "round"        |

Scenario: the tests get the new values
    Given a table that was updated by its oracle, and a tests file with the old rows in test.each
    When calling gen-report before gen-test
    Then the changed row is reported as failed
    When calling gen-test with the feature file and the tests file as its output
    Then test.each has the new rows, and the steps are not changed
    And gen-report compares the code with the new values

Scenario: only the oracle command runs oracles
    Given a table with old cells, and an oracle that throws an error
    When calling <command>
    Then the oracle is not called
    And there is no message about the old cells
Examples:
    | command      |
    | "gen-report" |
    | "gen-test"   |
    | "outline"    |
    | "check"      |

Scenario: gen-doc keeps the oracle of a table
    Given a feature file with one table that has @oracle:rounding
    When calling gen-doc with the tests file of this feature
    Then the table still has @oracle:rounding

Scenario: old cells as data
    Given a table with one old cell, and another one with an oracle that throws an error
    When calling runOracles of the SDK
    Then the result has the path, line, column, written value and expected value of the old cell
    And the result has the path, line and message of the table that cannot be checked
    And nothing is printed

Scenario: the web page uses the same oracle
    Given the TestOracle component with the function rounding of math.oracle.ts as its oracle
    When clicking run
    Then each cell of the page has the result that the oracle command expects for the same inputs

Scenario: copy a table that is ready for the feature file
    Given the TestOracle component with the function rounding of math.oracle.ts as its oracle
    When copying the inputs 1.5 and 2.5 with "ceil" and "floor"
    Then the copied table has the columns num, method and result, and a row for each of the 4 combinations
    And its text has quotes
    When pasting it below @oracle:rounding and calling oracle
    Then every cell matches

Scenario: pages made for older versions
    Given the TestOracle component with execute and without an oracle
    When clicking run and copy
    Then the page and the copied table are the same as in 1.1
