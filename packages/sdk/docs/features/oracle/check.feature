Feature: check of Examples by a test oracle

  Finds the results in the feature files that differ from their oracle, and changes nothing.
  The function of the SDK is runOracles, and the command is `oracle` of the unified CLI.

  1. A table names its oracle with a tag directly above its Examples, such as @oracle:rounding. This is an exported
     function with that name in an oracle file, such as tests/math.oracle.ts. It takes a row as an object and returns
     an object with the results, such as { result: 1235 }. It can be async.
  2. The names that it returns are the result columns. All the other columns are inputs.
  3. Results are compared by value, as toEqual of Jest does.

Scenario: every result matches
    Given a table with @oracle:rounding, where every result is the one of the oracle
    When calling oracle
    Then a short message has the number of tables and rows that were checked
    And the command should exit without an error code

Scenario: a result differs
    Given a table that matched its oracle until <change>
    When calling oracle
    Then a short message has the file, the line and the column of each result that differs
    And it has the value of the table and the value of the oracle, and does not say which one is right
    And the feature file is not changed
    And the command should exit with an error code
Examples:
    | change                                                   |
    | "a rule changed in plurals.json, which the oracle reads" |
    | "a bug was added to the code under test, which it calls" |
    | "someone wrote another result in the table"              |

Scenario: inputs that no row has
    Given an oracle whose function has inputs { method: ["ceil", "floor", "round"] }
    And a table that has no row with "round"
    When calling oracle
    Then a short message says that no row has the method "round"
    And no row is added
    And this message alone does not make the command exit with an error code

Scenario: columns that the oracle does not return
    Given a table with the columns num, method, note and result
    And an oracle that returns result and also reason, which is not in the table
    When calling oracle
    Then only result is compared

Scenario: one table with several result columns
    Given a table with the columns num, ceil and floor
    And an oracle that returns ceil and floor
    When calling oracle
    Then both columns are compared

Scenario: the same value in another format does not differ
    Given the oracle returns <returned>, and the cell is <cell>
    When calling oracle
    Then no result differs
Examples:
    | returned       | cell            |
    | 1235           | "1235.0"        |
    | "ceil"         | "'ceil'"        |
    | { a: 1, b: 2 } | "{ b: 2, a: 1}" |
    | undefined      | ""              |
    | NaN            | "0 / 0"         |

Scenario: tables without an oracle
    Given a scenario with two Examples tables, where only the second one has @oracle:rounding
    When calling oracle
    Then the first table is not checked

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
    When calling oracle
    Then a short message has the file, the line and <reason>
    And the other tables are still checked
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
    Given the tables of math/round.feature with @smoke, math/floor.feature and text/trim.feature
    And a result that differs in each of them
    When calling oracle with <options>
    Then only the tables of <features> are checked
Examples:
    | options                         | features       |
    | "the folder docs/features/math" | "round, floor" |
    | "the file math/round.feature"   | "round"        |
    | "tags @smoke"                   | "round"        |

Scenario: differences as data
    Given a table with a result that differs, and another one with an oracle that throws an error
    When calling runOracles of the SDK
    Then the result has the path, the line, the column, the value of the table and the value of the oracle
    And the result has the path, the line and the message of the table that cannot be checked
    And nothing is printed
