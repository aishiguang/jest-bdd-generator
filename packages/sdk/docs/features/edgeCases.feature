Feature: commands do not crash on unusual input

Scenario: missing file or folder
    Given a project without tests and features
    When calling <command> with <args>
    Then a short message names the missing <path>
    And the command should exit with an error code
Examples:
    | command        | args                                     | path                         |
    | "gen-test"     | ""                                       | "docs/features"              |
    | "gen-test"     | "pathGherkinInput=./docs/x.feature"      | "docs/x.feature"             |
    | "gen-doc"      | ""                                       | "tests"                      |
    | "gen-doc"      | "pathTestsInput=./tests/x.test.ts"       | "tests/x.test.ts"            |
    | "gen-comments" | ""                                       | "tests"                      |
    | "gen-comments" | "pathTestsInput=./tests/x.test.ts"       | "tests/x.test.ts"            |
    | "gen-report"   | ""                                       | "docs/features"              |
    | "gen-report"   | "pathFeatureInput=./docs/x.feature"      | "docs/x.feature"             |

Scenario: folders with other files
    Given folders that also have a README, a hidden file and a subfolder
    When calling <command> with the folder
    Then only the tests and feature files are used
    And the command succeeds
Examples:
    | command        |
    | "gen-test"     |
    | "gen-doc"      |
    | "gen-comments" |
    | "gen-report"   |

Scenario: one invalid file in a folder
    Given a folder with a valid and an invalid feature file
    When calling gen-test with the folder
    Then the tests of the valid file are generated
    And a short message names the invalid file
    And the command should exit with an error code

Scenario: output is a folder
    Given an output folder
    When calling <command> with the folder as pathOutput
    Then the output is <file> in that folder
Examples:
    | command        | file           |
    | "gen-test"     | "math.test.ts" |
    | "gen-doc"      | "math.feature" |
    | "gen-comments" | "math.test.ts" |

Scenario: report output is a file
    Given a file with the name of the output folder
    When calling gen-report with the file as pathOutput
    Then a short message says that it must be a folder
    And the command should exit with an error code

Scenario: tests file without tests
    Given a tests file with only <content>, and a written feature file
    When calling gen-doc
    Then the feature file is not overwritten
    And the command should exit with an error code
Examples:
    | content                         |
    | ""                              |
    | "test(\\"outside\\", () => {});" |
    | "describe((("                   |

Scenario: help and unknown options
    Given a project with a written feature file
    When calling <command> with --help
    Then the options are listed and no file is changed
    When calling <command> with an unknown option
    Then a warning names the unknown option
Examples:
    | command        |
    | "gen-test"     |
    | "gen-doc"      |
    | "gen-comments" |
    | "gen-report"   |

Scenario: every style of Jest tests
    Given a tests file with <style>
    When calling gen-doc, gen-comments, gen-test and gen-report
    Then no command crashes
    And the scenario next to it is still reported as passed
Examples:
    | style                     |
    | "a title in a variable"   |
    | "an arrow function"       |
    | "test.todo"               |
    | "no test function"        |
    | "examples in a variable"  |
    | "examples in arrays"      |
    | "a table of examples"     |
    | "shorthand examples"      |
    | "empty examples"          |
    | "a syntax error"          |

Scenario: failed example that cannot be told apart
    Given a test with examples in a variable, where the second one fails
    When calling gen-report
    Then the scenario is reported as failed

Scenario: every style of Gherkin examples
    Given a feature file with <style>
    When calling gen-test
    Then the generated tests are valid and have <expected>
Examples:
    | style                 | expected                                                   |
    | "text cells"          | "word: \"hello world\""                                    |
    | "identifiers"         | "word: hello"                                              |
    | "expressions"         | "word: [1, 2].length"                                      |
    | "empty cells"         | "word: undefined"                                          |
    | "names with spaces"   | "\"my key\": myKey"                                        |
    | "names like keywords" | "class: _class"                                            |
    | "names like numbers"  | "\"1st\": _1st"                                            |
    | "several tables"      | "{ word: 1 }, { word: 2 }"                                 |
    | "no rows"             | "test(\"add (docs/features/math.feature:3)\", async () =>" |

Scenario: identifier that the tests do not have
    Given a feature file with an identifier in its examples
    When calling jbgen testfile without a definition in the tests
    Then a warning names the identifier and how to write it as text
    When calling jbgen testfile with a definition in the tests
    Then there is no warning

Scenario: help explains the cells of the examples
    Given a user who does not know the rule for the cells
    When calling <command> with --help
    Then the help says that they are JavaScript or JSON
Examples:
    | command      |
    | "gen-test"   |
    | "gen-report" |

Scenario: cell that is not JavaScript or JSON
    Given a feature file with <cell> in its examples
    When calling gen-test
    Then a short message has the position and the text of the cell
    And no tests file is created
    And the command should exit with an error code
Examples:
    | cell              |
    | "hello big world" |
    | "it's"            |
    | "a) + (b"         |
    | "007"             |
    | "1 // one"        |

Scenario: step text that ends a comment
    Given a step with "*/" that another scenario already implements
    When calling jbgen testfile
    Then the generated tests are valid

Scenario: feature file without a Feature
    Given an empty feature file
    When calling gen-test
    Then a short message names the feature file
    And the command should exit with an error code

Scenario: project folder with a quote
    Given a project in a folder with a quote in its name
    When calling gen-report
    Then the scenario is reported as passed
