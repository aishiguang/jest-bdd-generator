Feature: Examples managed with a test oracle

  A test oracle is a function that gives the result for a row of inputs. There are several ways to manage a table with
  it, and all of them end in the same plain Gherkin table, so a team can use one of them or mix them.

  1. On the web page: people edit the rows, run them, and share the link of the page for review. The reviewed table is
     copied into the feature file. See oracle/page.feature.
  2. In the feature file: people edit the table, and the git diff is the review. This way needs no oracle at all.
  3. With the command: it finds the results that differ from the oracle later. See oracle/check.feature. It may also
     write them, with the git diff as the review, but this is still open. See oracle/update.feature.

  Rules for all of them:
  1. Only people choose the rows. The command never adds, changes or removes inputs.
  2. The feature file is the contract between teams. It is plain Gherkin with every value written out, so teams that
     use Cucumber for Python, Java or another language need neither the oracle nor this package.
  3. The oracle can be the code under test, so its results are not always right. A difference means that the table or
     the code is wrong, and only a person can tell which one.
  4. A review happens before a table is sent to other teams. The file needs no mark for it, and no command asks for one.

Scenario: every way ends in the same table
    Given the same rows in a feature file, which came from <way>
    When calling gen-test and gen-report with this file
    Then the tests and the report are the same for each way
Examples:
    | way                                    |
    | "the copy button of the page"          |
    | "a person who edited the feature file" |

Scenario: ways that are mixed
    Given a table that was copied from the page
    When a person adds a row in the feature file
    And pastes the whole table back into the page
    Then the page has all the rows, with the new one

Scenario: the feature file works without this package
    Given a feature file with @oracle:rounding above its Examples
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

Scenario: the tests get the new values
    Given a feature file with a new result in one row, and a tests file with the rows from before in test.each
    When calling gen-report before gen-test
    Then this row is reported as failed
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
    Given a feature file with one table that has @oracle:rounding
    When calling gen-doc with the tests file of this feature
    Then the table still has @oracle:rounding
