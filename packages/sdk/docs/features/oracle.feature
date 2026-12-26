Feature: Examples filled and checked by a test oracle

  A test oracle is a function that gives the result for a row of inputs. On the web page, people such as an operations
  team choose the inputs, try many of them at once, and copy the table into a feature file. This file is then the
  contract for the developers of every language. Here a table also names its oracle, so one command can find the
  results that differ later.

  1. Only people choose the rows, on the web page or in the file. The command never adds, changes or removes inputs.
  2. The feature file stays plain Gherkin with every value written out. Teams that use Cucumber for Python, Java or
     another language need neither the oracle nor this package.
  3. The oracle can be the code under test, so its results are not always right. A difference means that the table or
     the code is wrong, and only a person can tell which one. The command only checks, unless it is told to write.
  4. Results that the command wrote are not expected values yet. Their table gets the tag @unconfirmed, and a person
     removes it after reading them. The command never removes it.
  5. A table names its oracle with a tag directly above its Examples, such as @oracle:rounding. This is an exported
     function with that name in an oracle file, such as tests/math.oracle.ts. It takes a row as an object and returns
     an object with the results, such as { result: 1235 }. It can be async.
  6. The names that it returns are the result columns. All the other columns are inputs.
  7. Results are compared by value, as toEqual of Jest does, and are written as JavaScript or JSON like every cell.

  The function of the SDK is runOracles, and the command is `oracle` of the unified CLI. With update=empty it fills in
  the empty results, and with update=all it also replaces the ones that differ.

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

Scenario: written results wait for a person
    Given a table with @oracle:rounding and an empty result
    When calling oracle with update=empty
    Then the table has the tags @oracle:rounding and @unconfirmed
    When calling oracle again
    Then a short message says that the results of this table are not confirmed
    And the command should exit with an error code
    When a person removes @unconfirmed and oracle is called again
    Then every result matches
    And the command should exit without an error code

Scenario: nothing to write
    Given a table with <tags>, where every result matches
    When calling oracle with update=all
    Then the feature file is not changed, and its tags are still <tags>
Examples:
    | tags                            |
    | "@oracle:rounding"              |
    | "@oracle:rounding @unconfirmed" |

Scenario: unconfirmed results in the other commands
    Given a table with @unconfirmed whose tests pass
    When calling gen-report
    Then its rows are reported as passed, and the report shows @unconfirmed
    When calling gen-report with tags "not @unconfirmed"
    Then its rows are not in the report

Scenario: inputs that no row has
    Given an oracle whose function has inputs { method: ["ceil", "floor", "round"] }
    And a table that has no row with "round"
    When calling oracle with update=all
    Then a short message says that no row has the method "round"
    And no row is added
    And this message alone does not make the command exit with an error code

Scenario: the feature file works without this package
    Given a feature file with @oracle:rounding and @unconfirmed, where the command filled in the results
    When reading it with the Gherkin parser of Cucumber
    Then every row has the same values as in the file

Scenario: a team that receives only the feature file
    Given a feature file with @oracle:rounding and its tests file, in a project without oracle files
    When calling <command>
    Then the result is the same as without the tag
Examples:
    | command      |
    | "gen-test"   |
    | "gen-report" |

Scenario: columns that the oracle does not return
    Given a table with the columns num, method, note and result
    And an oracle that returns result and also reason, which is not in the table
    When calling oracle with update=all
    Then only cells of result can change
    And no column is added

Scenario: one table with several result columns
    Given a table with the columns num, ceil and floor
    And an oracle that returns ceil and floor
    When calling oracle with update=all
    Then the results that differ have new values in both columns

Scenario: the same value in another format does not differ
    Given the oracle returns <returned>, and the cell is <cell>
    When calling oracle with update=all
    Then the feature file is not changed
Examples:
    | returned       | cell            |
    | 1235           | "1235.0"        |
    | "ceil"         | "'ceil'"        |
    | { a: 1, b: 2 } | "{ b: 2, a: 1}" |
    | undefined      | ""              |
    | NaN            | "0 / 0"         |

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
    Given a table that is already @unconfirmed, with <layout> and one result that differs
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

Scenario: tables without an oracle
    Given a scenario with two Examples tables, where only the second one has @oracle:rounding
    When calling oracle with update=all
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
    When calling oracle with update=all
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
    Given the tables of math/round.feature with @smoke, math/floor.feature and text/trim.feature
    And a result that differs in each of them
    When calling oracle with update=all and <options>
    Then only the tables of <features> are updated
Examples:
    | options                         | features       |
    | "the folder docs/features/math" | "round, floor" |
    | "the file math/round.feature"   | "round"        |
    | "tags @smoke"                   | "round"        |

Scenario: the tests get the new values
    Given a table where the command replaced a result, and a tests file with the rows from before in test.each
    When calling gen-report before gen-test
    Then the replaced row is reported as failed
    When calling gen-test with the feature file and the tests file as its output
    Then test.each has the new rows, and the steps are not changed
    And gen-report compares the code with the new values

Scenario: only the oracle command runs oracles
    Given a table with a result that differs, and an oracle that throws an error
    When calling <command>
    Then the oracle is not called
    And there is no message about results that differ
Examples:
    | command      |
    | "gen-report" |
    | "gen-test"   |
    | "outline"    |
    | "check"      |

Scenario: gen-doc keeps the oracle of a table
    Given a feature file with one table that has @oracle:rounding and @unconfirmed
    When calling gen-doc with the tests file of this feature
    Then the table still has both tags

Scenario: differences as data
    Given a table with a result that differs, an @unconfirmed table, and one with an oracle that throws an error
    When calling runOracles of the SDK
    Then the result has the path, the line, the column, the value of the table and the value of the oracle
    And the result has the path and the line of the unconfirmed table
    And the result has the path, the line and the message of the table that cannot be checked
    And nothing is printed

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
    Given the TestOracle component with the oracle rounding, and <confirmed> of its 4 results confirmed by a person
    When copying the table
    Then it has <tags> above Examples, a column for each input and result, and a row for each result
    And its text has quotes
    When pasting it below a scenario and calling oracle
    Then no result differs
Examples:
    | confirmed | tags                            |
    | 4         | "@oracle:rounding"              |
    | 3         | "@oracle:rounding @unconfirmed" |
    | 0         | "@oracle:rounding @unconfirmed" |

Scenario: a confirmed result changes on the page
    Given a result that a person confirmed on the page
    When editing an input of its row and clicking run
    Then this result is not confirmed any more

Scenario: pages made for older versions
    Given the TestOracle component with execute and without an oracle
    When editing the rows, and clicking run and copy
    Then the page and the copied table are the same as in 1.1
