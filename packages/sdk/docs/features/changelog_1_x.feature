Feature: update to 1.x

Scenario: npm audit
    Given the project is updated to 1.x
    When running npm audit
    Then there should be no vulnerabilities reported
    
Scenario: Node.js 20 or later
    Given the package.json of jest-bdd-generator
    Then its engines accept Node.js 20, 22, and 24 and later
    And they do not accept Node.js 18 or 21

Scenario: generate tests CLI without tests input specified
    Given a pathGherkinInput in the CLI
    And pathTestsInput is not specified
    When calling generate test API 
    Then default file name is the gherkin file name with .test.ts extension
    And the default path is ./tests/
    When the default file does not exist
    Then tests will be generated with a blank template
    And the file should have properly wrapped around `describe()`

Scenario: generate tests CLI when the specified tests do not exist
    Given a pathGherkinInput in the CLI
    And pathTestsInput is <input>, which does not exist
    When calling generate test API
    Then a complete tests file is created at ./tests/math.test.ts
    And the file has the import and the outermost `describe()`
Examples:
    | input                  |
    | "./tests/math.test.ts" |
    | "./tests"              |

Scenario: generate tests CLI when the default tests file exists
    Given a pathGherkinInput in the CLI
    And pathTestsInput is not specified
    And the default file exists
    When calling generate test API
    Then the steps are reused from the default file
    And the default file is not overwritten

Scenario: generate simple tests without examples
    Given a gherkin file with multiple scenarios without examples
    When calling generate test API
    Then the tests will be generated without test.each()
    And the testFn will not have parameters

Scenario: reporting with gen-report API with special characters in step comments
    Given a jest test file and matching gherkin file
    When calling gen-report API
    Then the generated steps comments <Origin> are properly formatted and escaped to <Escaped>
    Then the report will be generated with the correct status for each step
Examples:
    | Origin            | Escaped                        |
    | "N / 3"           | "N \\\\/ 3"                    |
    | "a(b) and (c)"    | "a\\\\(b\\\\) and \\\\(c\\\\)" |
    | "a literal {key}" | "a literal \\\\{key\\\\}"      |
    | "C:\\\\temp"      | "C:\\\\\\\\temp"               |

Scenario: reporting with gen-report API and js-dom
    Given a jest test file and matching gherkin file
    And js-dom is enabled
    When calling gen-report API 
    Then delegate call to jest should not fail due to 'testEnvironmentOptions'
    Then the report will be generated with the correct status for each step

Scenario: reporting with gen-report fails
    Given a jest test file and matching gherkin file
    When calling gen-report API 
    And the delegate call to jest fails
    Then the test report should be generated with an error status
    And the command should exit with an error code

Scenario: unified CLI entry
    Given a project that uses jest-bdd-generator
    When running <command> with <subcommand>
    Then the output has <expected>
Examples:
    | command              | subcommand | expected                |
    | "jbgen"              | "report"   | "1 scenario (1 passed)" |
    | "jbgen"              | "doc"      | "Feature: math"         |
    | "jbgen"              | "testfile" | "describe("             |
    | "jbgen"              | "comments" | "//@Given a number"     |
    | "jest-bdd-generator" | "report"   | "1 scenario (1 passed)" |
    | "jest-bdd-generator" | "doc"      | "Feature: math"         |
    | "jest-bdd-generator" | "testfile" | "describe("             |
    | "jest-bdd-generator" | "comments" | "//@Given a number"     |

Scenario: unified CLI entry with an unknown subcommand
    Given a project that uses jest-bdd-generator
    When running <command> with an unknown subcommand
    Then the available subcommands are listed
    And the command should exit with an error code
Examples:
    | command              |
    | "jbgen"              |
    | "jest-bdd-generator" |

Scenario: jbgen test is not a subcommand
    Given a project that uses jest-bdd-generator
    When running jbgen test with a feature file
    Then no tests file is written
    And the output says that test is unknown, and lists testfile
    And the command should exit with an error code

Scenario: help of the unified CLI entry
    Given a project that uses jest-bdd-generator
    When running <command> with --help, and its subcommand report with --help
    Then the first help lists the subcommands, and says that jbgen is short for jest-bdd-generator
    And the second help shows <usage> and the options of report
Examples:
    | command              | usage                              |
    | "jbgen"              | "Usage: jbgen report"              |
    | "jest-bdd-generator" | "Usage: jest-bdd-generator report" |

Scenario: old command names
    Given a project that uses jest-bdd-generator
    When running <old> and <new> with the same options
    Then both have the same standard output and exit code
    And only <old> warns that it will be removed, and says to run <new>
Examples:
    | old            | new              |
    | "gen-report"   | "jbgen report"   |
    | "gen-doc"      | "jbgen doc"      |
    | "gen-test"     | "jbgen testfile" |
    | "gen-comments" | "jbgen comments" |

Scenario: old command names keep their exit code
    Given a project with a test that fails
    When running gen-report
    Then the command should exit with an error code
    And the warning is only in the standard error

Scenario: updating to 1.x in a project with an older Jest
    Given a project that uses Jest <version>
    When updating jest-bdd-generator to 1.x
    Then the project can keep its Jest version
Examples:
    | version  |
    | "24.9.0" |
    | "25.5.4" |
    | "26.6.3" |
    | "27.5.1" |
    | "28.1.3" |
    | "29.0.0" |
    | "30.0.0" |
