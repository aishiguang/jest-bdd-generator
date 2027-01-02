Feature: path rules for features and tests

  Every feature and every tests file has a name: its path inside ./docs/features or ./tests, without the ending.
  Another folder given to a command takes the place of the default one, unless it is inside of it.

  1. A name has parts, and only a dot or a folder separates them. So math.round and math/round are the same name.
  2. A file can be replaced by a series of files or by a folder: math, math.round and math/round.
     A feature and a tests file match when all the parts of one name are the start of the other one.
  3. Each tests file belongs to the feature with the closest name only. A feature that only has a summary of the features
     below it takes no tests files away from them.
  4. A folder is read with all of its subfolders, except hidden ones and node_modules.

Scenario: one feature with one or several tests files
    Given the feature file docs/features/math.feature
    And a tests folder with <files>, which have one scenario each
    When calling gen-report with the feature file
    Then the scenarios of all these files are reported as passed
Examples:
    | files                                                   |
    | "math.test.ts"                                          |
    | "math.test.tsx"                                         |
    | "math.round.test.ts, math.floor.test.tsx"               |
    | "math/round.test.ts, math/deep/floor.test.ts"           |
    | "math.test.ts, math/round.test.ts"                      |
    | "math.test.ts, math.round.test.ts, math/floor.test.tsx" |

Scenario: several features with one tests file
    Given the feature files <features>, and no math.feature
    And one tests file tests/math.test.ts with all of their scenarios
    When calling gen-report with the folder docs/features
    Then every scenario is reported as passed
Examples:
    | features                                 |
    | "math.round.feature, math.floor.feature" |
    | "math/round.feature, math/floor.feature" |

Scenario: features and tests in the same tree
    Given the feature file docs/features/<feature>
    And the tests file tests/<tests>
    When calling gen-report with the feature file
    Then the scenario is reported as passed
Examples:
    | feature                   | tests                     |
    | "math/round.feature"      | "math/round.test.ts"      |
    | "math/round.feature"      | "math.round.test.ts"      |
    | "math.round.feature"      | "math/round.test.ts"      |
    | "math/deep/round.feature" | "math/deep/round.test.ts" |

Scenario: only a dot or a folder ends a part of a name
    Given only the feature file <feature> and the tests file <tests>
    When calling gen-report with the feature file
    Then the tests file is used: <used>
Examples:
    | feature        | tests                | used  |
    | "log.feature"  | "log.error.test.ts"  | true  |
    | "log.feature"  | "log/error.test.ts"  | true  |
    | "log.feature"  | "login.test.ts"      | false |
    | "log.feature"  | "login/form.test.ts" | false |
    | "log.feature"  | "log-error.test.ts"  | false |
    | "log.feature"  | "log_in.test.ts"     | false |
    | "log.feature"  | "logError.test.ts"   | false |
    | "log.feature"  | "blog.test.ts"       | false |
    | "log.feature"  | "error.log.test.ts"  | false |
    | "数学.feature" | "数学.round.test.ts" | true  |
    | "数学.feature" | "数学题.test.ts"     | false |
    | "[id].feature" | "[id].test.tsx"      | true  |

Scenario: the closest feature name gets the tests file
    Given the feature files <features>, which have the same scenario
    And the tests file <tests> with this scenario
    When calling gen-report with each of the feature files
    Then the scenario is only reported as passed for <owner>
Examples:
    | features                           | tests                   | owner                |
    | "user.feature, user.login.feature" | "user.login.test.ts"    | "user.login.feature" |
    | "user.feature, user.login.feature" | "user/login/ok.test.ts" | "user.login.feature" |
    | "user.feature, user.login.feature" | "user.test.ts"          | "user.feature"       |
    | "math.feature, math/round.feature" | "math.round.test.ts"    | "math/round.feature" |
    | "math.feature, math/round.feature" | "math/floor.test.ts"    | "math.feature"       |

Scenario: a feature with only a summary does not take the tests of the features below it
    Given the feature files math/round.feature and math/floor.feature
    And one tests file tests/math.test.ts with all of their scenarios
    When adding a math.feature that has a summary and no scenarios
    And calling gen-report with <path>
    Then <scenarios> are still reported as passed
    And there is no warning that math.feature has no tests
Examples:
    | path                               | scenarios      |
    | "docs/features"                    | "round, floor" |
    | "docs/features/math/round.feature" | "round"        |

Scenario: the closest name also counts when several files have the scenario
    Given the tests files math.test.ts and math.round.test.ts, which have the same scenario name
    And the scenario fails only in math.round.test.ts
    When calling gen-report with math.feature
    Then the scenario is reported as passed

Scenario: the tree can start at the given folder
    Given the feature file <feature> and the tests file <tests>
    When calling gen-report with <args>
    Then the scenario is reported as passed
Examples:
    | feature                           | tests                       | args                                                                    |
    | "docs/features/math.feature"      | "tests/unit/math.test.ts"   | "pathFeatureInput=docs/features/math.feature pathTestsInput=tests/unit" |
    | "docs/features/unit/math.feature" | "tests/math.test.ts"        | "pathFeatureInput=docs/features/unit/math.feature"                      |
    | "docs/features/unit/math.feature" | "tests/math.test.ts"        | "pathFeatureInput=docs/features/unit"                                   |
    | "specs/math/round.feature"        | "checks/math.round.test.ts" | "pathFeatureInput=specs pathTestsInput=checks"                          |

Scenario: tests file that matches no feature
    Given the feature file math.feature and the tests file rounding.test.ts with its scenario
    When calling gen-report with <paths>
    Then the scenario is reported as <result>
Examples:
    | paths                             | result      |
    | "both folders"                    | "passed"    |
    | "the feature file and tests file" | "passed"    |
    | "only the feature file"           | "undefined" |

Scenario: run a part of the tree
    Given the feature files math/round.feature, math/floor.feature and text/trim.feature
    And a tests file for each of them in the same tree
    When calling gen-report with <path> and without pathTestsInput
    Then only <features> are reported
    And only their tests files run in Jest
    And the report is <report>
Examples:
    | path                               | features             | report                                |
    | "docs/features"                    | "round, floor, trim" | "docs/reports/tests-report.html"      |
    | "docs/features/math"               | "round, floor"       | "docs/reports/math/tests-report.html" |
    | "docs/features/math/round.feature" | "round"              | "docs/reports/math/round-report.html" |

Scenario: many tests files run in one Jest
    Given 20 features with a tests file each, where one test fails and one file cannot run
    When calling gen-report with the folder docs/features
    Then Jest is started only once
    And 18 scenarios are reported as passed and 2 as failed

Scenario: files that are not used
    Given a tests folder with math/round.test.ts and <other>
    When calling <command> with the tests folder
    Then only math/round.test.ts is used
Examples:
    | command        | other                            |
    | "gen-report"   | "math/helpers.ts"                |
    | "gen-report"   | "math/README.md"                 |
    | "gen-report"   | ".cache/round.test.ts"           |
    | "gen-report"   | "node_modules/lib/round.test.ts" |
    | "gen-doc"      | "math/helpers.ts"                |
    | "gen-comments" | "node_modules/lib/round.test.ts" |

Scenario: a folder keeps its tree in the output
    Given <input> with math/round and text/round
    When calling <command> with the folder and an empty output folder
    Then the output folder has <first> and <second>
Examples:
    | command        | input             | first                | second               |
    | "gen-test"     | "a docs/features" | "math/round.test.ts" | "text/round.test.ts" |
    | "gen-doc"      | "a tests folder"  | "math/round.feature" | "text/round.feature" |
    | "gen-comments" | "a tests folder"  | "math/round.test.ts" | "text/round.test.ts" |

Scenario: React tests keep their ending
    Given the tests file tests/button.test.tsx with JSX and the feature file button.feature
    When calling <command> with an output folder
    Then the output is <file> in that folder
    And its JSX is still valid
Examples:
    | command          | file              |
    | "jbgen testfile"     | "button.test.tsx" |
    | "jbgen comments" | "button.test.tsx" |

Scenario: gen-test reuses the steps of all the tests files
    Given the feature file math.feature with the scenarios round, floor and ceil
    And tests/math.test.ts with round, and tests/math/floor.test.ts with floor
    When calling gen-test with the feature file
    Then the output is the content of math.test.ts with ceil added
    And ceil reuses the steps of both files
    And floor is not generated again
    And no existing file is changed

Scenario: gen-test when only a folder of tests exists
    Given the feature file math.feature with the scenarios round and ceil
    And tests/math/round.test.ts with round, and no tests/math.test.ts
    When calling gen-test with the feature file
    Then tests/math.test.ts is created with only ceil
    When calling gen-test with a feature file that has only round
    Then no file is created
    And a short message says that every scenario has a test

Scenario: gen-test notices new steps in the other tests files
    Given a feature with the scenarios round and floor, where a step of floor is renamed
    And <files> that have the tests with the old step
    When calling gen-test with the feature file
    Then a warning has the tests file, the test and the new step, and how to add it
    And no tests are generated for floor
    When calling gen-test with that tests file as pathTestsInput
    Then the output has the new step, and there is no warning
    And round is not generated again
Examples:
    | files                               |
    | "math.unit.test.ts"                 |
    | "math.test.ts, math/floor.test.ts"  |
    | "math/round.test.ts, math/floor.test.ts" |

Scenario: gen-test has no warning when the tests files have all the steps
    Given a feature and a series of tests files that have all of its steps, also as assertions or in several files
    When calling gen-test with the feature file
    Then there is no warning

Scenario: gen-test finds titles with $a in the other tests files
    Given a feature with the title "round <a>", and math.unit.test.ts with "round $a"
    When calling gen-test with the feature file
    Then a short message says that every scenario has a test

Scenario: no tests are generated for a feature with only a summary
    Given a math.feature that has a summary and no scenarios
    When calling gen-test with <args>
    Then no file is created
    And a short message says that the feature has no scenarios
    And the command should exit without an error code
Examples:
    | args                                                              |
    | "pathGherkinInput=./docs/features/math.feature"                   |
    | "pathGherkinInput=./docs/features"                                |
    | "pathGherkinInput=./docs/features/math.feature pathOutput=./out/" |

Scenario: two tests files for the same output
    Given the tests files math.test.ts and math.test.tsx
    When calling gen-doc with the tests folder
    Then a short message names both files
    And math.feature is not written
    And the features of the other tests files are written
    And the command should exit with an error code

Scenario: feature without tests in a batch
    Given the feature files math/round.feature and math/floor.feature with <steps>
    And a tests file only for round
    When calling gen-report with the folder docs/features/math
    Then round is reported as passed and floor as <result>
    And a short message names math/floor.feature and the tests file it needs
    And the command should exit with an error code
Examples:
    | steps             | result      |
    | "the same steps"  | "failed"    |
    | "different steps" | "undefined" |
